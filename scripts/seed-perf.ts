import { getDb, getPool, schema } from '@/lib/db';
import { eq } from 'drizzle-orm';
import { createClient } from '@/lib/services/clients';
import { createEngagement } from '@/lib/services/engagements';
import { search } from '@/lib/services/search';
import { getPortfolio } from '@/lib/services/dashboard';

// 50 clients x 2 engagements, then timing against the budgets. Use a scratch DB.
async function main() {
  const db = getDb();
  const [fw] = await db.select().from(schema.frameworks).where(eq(schema.frameworks.code, 'KSIA-L3-V2'));
  if (!fw) throw new Error('run pnpm seed first');
  const [admin] = await db.select().from(schema.admins).limit(1);
  const existing = (await db.select({ id: schema.clients.id }).from(schema.clients)).length;
  for (let i = existing; i < 50; i++) {
    const c = await createClient(admin.id, { name: `Perf Client ${i}`, nameAr: '', sector: 'Finance', shortCode: `P${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}` });
    if (!c.ok) continue;
    for (const n of ['2026 Engagement', '2027 Surveillance']) await createEngagement({ clientId: c.id, frameworkId: fw.id, name: n, actorId: admin.id });
  }
  const time = async (label: string, fn: () => Promise<unknown>, runs = 20) => {
    const ts: number[] = [];
    for (let i = 0; i < runs; i++) { const t = performance.now(); await fn(); ts.push(performance.now() - t); }
    ts.sort((a, b) => a - b);
    console.log(`${label}: p50 ${ts[Math.floor(runs / 2)].toFixed(0)} ms, p95 ${ts[Math.floor(runs * 0.95)].toFixed(0)} ms`);
  };
  await time('search "pac mfa"', () => search('pac mfa'));
  await time('search "risk register"', () => search('risk register'));
  await time('portfolio', () => getPortfolio());
  await getPool().end();
}
main().catch((e) => { console.error(e); process.exit(1); });
