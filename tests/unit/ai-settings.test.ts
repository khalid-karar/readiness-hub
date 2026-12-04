import { describe, expect, it } from 'vitest';
import { openSecret, sealSecret } from '@/lib/secret-box';
import { baseUrl, probe } from '@/lib/services/ai-settings';

const S = { region: 'me-riyadh-1', model: 'cohere.command-a-03-2025', projectId: null };
const KEY = 'sk-test-secret-123456';
const fake = (status: number, body: unknown, seen?: { url?: string; init?: RequestInit }) =>
  (async (url: string, init?: RequestInit) => { if (seen) { seen.url = url; seen.init = init; } return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch;

describe('secret box', () => {
  it('round-trips and rejects the wrong key or tampering', () => {
    const sealed = sealSecret(KEY, 'a'.repeat(32));
    expect(sealed).not.toContain(KEY);
    expect(openSecret(sealed, 'a'.repeat(32))).toBe(KEY);
    expect(openSecret(sealed, 'b'.repeat(32))).toBeNull();
    expect(openSecret(sealed.slice(0, -4) + 'AAAA', 'a'.repeat(32))).toBeNull();
  });
});

describe('AI connection probe', () => {
  it('builds the Riyadh OpenAI-compatible URL and sends the key as a bearer token', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const r = await probe(S, KEY, fake(200, { choices: [{ message: { content: 'OK' } }] }, seen));
    expect(r.ok).toBe(true);
    expect(seen.url).toBe(`${baseUrl('me-riyadh-1')}/chat/completions`);
    expect(seen.url).toContain('inference.generativeai.me-riyadh-1.oci.oraclecloud.com/openai/v1');
    expect((seen.init?.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
  });
  it('reports HTTP errors without leaking the key', async () => {
    const r = await probe(S, KEY, fake(401, { error: { message: `bad key ${KEY}` } }));
    expect(r.ok).toBe(false);
    expect(r.message).toContain('HTTP 401');
    expect(r.message).not.toContain(KEY);
  });
  it('sends the project header only when set', async () => {
    const seen: { init?: RequestInit } = {};
    await probe({ ...S, projectId: 'ocid1.project.x' }, KEY, fake(200, { choices: [{ message: { content: 'OK' } }] }, seen));
    expect((seen.init?.headers as Record<string, string>)['OpenAI-Project']).toBe('ocid1.project.x');
  });
});
