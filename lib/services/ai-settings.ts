// OCI Generative AI connection settings (Cohere via the OpenAI-compatible endpoint).
// The API key is write-only from the UI: stored encrypted, never returned, never logged.
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { audit } from '@/lib/audit';
import { openSecret, sealSecret } from '@/lib/secret-box';

const KEY = 'ai';

export const aiSettingsInput = z.object({
  region: z.string().trim().regex(/^[a-z]{2}-[a-z]+-\d$/, 'Region looks like me-riyadh-1'),
  model: z.string().trim().min(3, 'Model or endpoint ID is required').max(300),
  projectId: z.string().trim().max(300).transform((v) => (v === '' ? null : v)),
  apiKey: z.string().trim().max(500).transform((v) => (v === '' ? null : v)), // empty = keep the saved key
});

export type LastTest = { at: string; ok: boolean; ms: number; message: string };
export type AiSettings = { region: string; model: string; projectId: string | null; keyLast4: string | null; lastTest: LastTest | null };

export const DEFAULT_AI: AiSettings = { region: 'me-riyadh-1', model: '', projectId: null, keyLast4: null, lastTest: null };

/** Base URL is built from the region only, so the app can never be pointed at an arbitrary host. */
export const baseUrl = (region: string) => `https://inference.generativeai.${region}.oci.oraclecloud.com/openai/v1`;

export function settingsKeyAvailable(): boolean {
  return Boolean(getEnv().SETTINGS_KEY);
}

export async function getAiSettings(): Promise<AiSettings> {
  const [row] = await getDb().select().from(schema.appSettings).where(eq(schema.appSettings.key, KEY));
  return row ? { ...DEFAULT_AI, ...(row.value as Partial<AiSettings>) } : DEFAULT_AI;
}

async function getApiKey(): Promise<string | null> {
  const secret = getEnv().SETTINGS_KEY;
  if (!secret) return null;
  const [row] = await getDb().select({ s: schema.appSettings.secretEnc }).from(schema.appSettings).where(eq(schema.appSettings.key, KEY));
  return row?.s ? openSecret(row.s, secret) : null;
}

export async function saveAiSettings(actorId: string, raw: Record<string, unknown>, ip: string | null): Promise<{ ok: boolean; error?: string }> {
  const parsed = aiSettingsInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' };
  const secret = getEnv().SETTINGS_KEY;
  if (parsed.data.apiKey && !secret) return { ok: false, error: 'SETTINGS_KEY is not set on the server, so the API key cannot be stored safely.' };
  const cur = await getAiSettings();
  const next: AiSettings = {
    region: parsed.data.region, model: parsed.data.model, projectId: parsed.data.projectId,
    keyLast4: parsed.data.apiKey ? parsed.data.apiKey.slice(-4) : cur.keyLast4,
    lastTest: null, // settings changed: previous test no longer proves anything
  };
  const db = getDb();
  const values = { key: KEY, value: next, updatedById: actorId, updatedAt: new Date(), ...(parsed.data.apiKey && secret ? { secretEnc: sealSecret(parsed.data.apiKey, secret) } : {}) };
  await db.insert(schema.appSettings).values(values).onConflictDoUpdate({ target: schema.appSettings.key, set: values });
  await audit({
    actorId, entityType: 'settings', entityId: KEY, action: 'ai.settings_updated', ip,
    diff: { region: { from: cur.region, to: next.region }, model: { from: cur.model, to: next.model }, projectId: { from: cur.projectId, to: next.projectId }, apiKeyChanged: Boolean(parsed.data.apiKey) },
  });
  return { ok: true };
}

type Fetch = typeof fetch;

/** Sends a tiny chat request. Never includes the key in the returned message. */
export async function probe(s: Pick<AiSettings, 'region' | 'model' | 'projectId'>, apiKey: string, f: Fetch = fetch): Promise<LastTest> {
  const started = Date.now();
  const done = (ok: boolean, message: string): LastTest => ({ at: new Date().toISOString(), ok, ms: Date.now() - started, message: message.split(apiKey).join('[key]').slice(0, 300) });
  try {
    const res = await f(`${baseUrl(s.region)}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}`, ...(s.projectId ? { 'OpenAI-Project': s.projectId } : {}) },
      body: JSON.stringify({ model: s.model, messages: [{ role: 'user', content: 'Reply with the single word OK.' }], max_tokens: 5, temperature: 0 }),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    let body: { error?: { message?: string }; message?: string; choices?: { message?: { content?: string } }[] } = {};
    try { body = JSON.parse(text); } catch { /* non-JSON error page */ }
    if (!res.ok) return done(false, `HTTP ${res.status}: ${body.error?.message ?? body.message ?? text.slice(0, 160) ?? res.statusText}`);
    const reply = body.choices?.[0]?.message?.content?.trim();
    return reply ? done(true, `Connected. Model replied: "${reply.slice(0, 40)}"`) : done(false, 'Connected, but the response had no message content. Check the model or endpoint ID.');
  } catch (e) {
    const name = e instanceof Error ? e.name : '';
    return done(false, name === 'TimeoutError' ? 'No response within 20 seconds.' : `Could not reach ${baseUrl(s.region)} (${e instanceof Error ? e.message : 'network error'}).`);
  }
}

export async function testAiConnection(actorId: string, ip: string | null, f: Fetch = fetch): Promise<LastTest> {
  const s = await getAiSettings();
  const at = new Date().toISOString();
  let result: LastTest;
  if (!s.model) result = { at, ok: false, ms: 0, message: 'Save a model or endpoint ID first.' };
  else {
    const key = await getApiKey();
    result = key ? await probe(s, key, f) : { at, ok: false, ms: 0, message: settingsKeyAvailable() ? 'No API key saved (or it was saved under a different SETTINGS_KEY).' : 'SETTINGS_KEY is not set on the server.' };
  }
  await getDb().update(schema.appSettings).set({ value: { ...s, lastTest: result } }).where(eq(schema.appSettings.key, KEY));
  await audit({ actorId, entityType: 'settings', entityId: KEY, action: 'ai.connection_tested', ip, diff: { ok: result.ok, ms: result.ms, region: s.region, model: s.model } });
  return result;
}

export type ChatMessage = { role: 'system' | 'user'; content: string };

/** One chat completion against the configured OCI model. Content is never logged. */
export async function aiChat(messages: ChatMessage[], maxTokens: number, f: Fetch = fetch): Promise<{ ok: true; content: string; model: string } | { ok: false; error: string }> {
  const s = await getAiSettings();
  if (!s.model) return { ok: false, error: 'AI is not configured. Set it up in Admins → AI settings.' };
  const key = await getApiKey();
  if (!key) return { ok: false, error: 'No AI API key saved (or SETTINGS_KEY changed).' };
  try {
    const res = await f(`${baseUrl(s.region)}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, ...(s.projectId ? { 'OpenAI-Project': s.projectId } : {}) },
      body: JSON.stringify({ model: s.model, messages, max_tokens: maxTokens, temperature: 0 }),
      signal: AbortSignal.timeout(120_000),
    });
    const text = await res.text();
    let body: { error?: { message?: string }; choices?: { message?: { content?: string } }[] } = {};
    try { body = JSON.parse(text); } catch { /* ignore */ }
    if (!res.ok) return { ok: false, error: `AI service error HTTP ${res.status}: ${(body.error?.message ?? '').split(key).join('[key]').slice(0, 200)}` };
    const content = body.choices?.[0]?.message?.content;
    return content ? { ok: true, content, model: s.model } : { ok: false, error: 'The AI returned an empty answer.' };
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.name === 'TimeoutError' ? 'The AI did not answer within 2 minutes.' : 'Could not reach the AI service.' };
  }
}
