import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb, getPool, schema } from '@/lib/db';
import { createAdmin } from '@/lib/admins';
import { createClient } from '@/lib/services/clients';
import { createEngagement } from '@/lib/services/engagements';
import { uploadEvidence } from '@/lib/services/documents';
import { saveAiSettings } from '@/lib/services/ai-settings';
import { latestReview, reviewItemEvidence } from '@/lib/ai/review';
import { resetDb, seedKsia } from '../helpers/db';

let adminId: string; let itemId: string; let clientId: string;
const reply = (content: string) => (async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })) as unknown as typeof fetch;

beforeEach(async () => {
  await resetDb();
  const frameworkId = await seedKsia();
  await createAdmin(null, 'a@example.com', 'A');
  adminId = (await getDb().select().from(schema.admins))[0]!.id;
  const c = await createClient(adminId, { name: 'Acme', shortCode: 'ACME' });
  if (!c.ok) throw new Error(c.error);
  clientId = c.id;
  const { engagementId } = await createEngagement({ clientId, frameworkId, name: 'L3', actorId: adminId });
  [{ id: itemId }] = await getDb().select({ id: schema.items.id }).from(schema.items).where(and(eq(schema.items.engagementId, engagementId), eq(schema.items.title, 'Approved Cybersecurity Policy')));
  await saveAiSettings(adminId, { region: 'me-riyadh-1', model: 'cohere.command-a-03-2025', projectId: '', apiKey: 'sk-test-ai-key-1234' }, null);
});

describe('AI evidence review', () => {
  it('refuses without evidence', async () => {
    expect((await reviewItemEvidence(adminId, itemId, null, reply('{}'))).error).toMatch(/Attach evidence/);
  });

  it('reviews readable evidence, stores the verdict and audits it without file contents', async () => {
    const up = await uploadEvidence({ actorId: adminId, clientId, itemId, fileName: 'policy.txt', data: Buffer.from('Acme Cybersecurity Policy v1.0. Approved by CEO on 2026-11-01. Next review 2027-11-01.') });
    expect(up.ok).toBe(true);
    const r = await reviewItemEvidence(adminId, itemId, null, reply(JSON.stringify({
      verdict: 'PARTIAL', summary: 'Signed and dated, but no communication proof.',
      criteria: [{ index: 0, status: 'met', reason: 'CEO approval stated', quote: 'Approved by CEO on 2026-11-01' }], checks: [], redFlags: [],
    })));
    expect(r).toEqual({ ok: true, verdict: 'PARTIAL' });
    const latest = await latestReview(itemId);
    expect(latest?.verdict).toBe('PARTIAL');
    const { rows } = await getPool().query("select diff::text d from activity_log where action='item.ai_reviewed'");
    expect(rows).toHaveLength(1);
    expect(rows[0].d).not.toContain('Approved by CEO');
  });

  it('records an unreadable AI answer as ERROR', async () => {
    await uploadEvidence({ actorId: adminId, clientId, itemId, fileName: 'policy.txt', data: Buffer.from('Some policy text') });
    const r = await reviewItemEvidence(adminId, itemId, null, reply('I cannot help with that.'));
    expect(r.ok).toBe(false);
    expect((await latestReview(itemId))?.verdict).toBe('ERROR');
  });
});
