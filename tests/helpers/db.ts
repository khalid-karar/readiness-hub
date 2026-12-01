import { readFile } from 'node:fs/promises';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { getPool } from '@/lib/db';
import { parseFrameworkXlsx } from '@/lib/import/framework-xlsx';
import { commitFramework } from '@/lib/import/commit';
import { DEV_OUTBOX } from '@/lib/email';

export async function resetDb(): Promise<void> {
  const { rows } = await getPool().query("select tablename from pg_tables where schemaname = 'public'");
  const list = rows.map((r) => `"${r.tablename}"`).join(', ');
  await getPool().query(`truncate ${list} restart identity cascade`);
  await rm(DEV_OUTBOX, { force: true });
  await rm(path.resolve('.test-storage'), { recursive: true, force: true });
}

export async function seedKsia(): Promise<string> {
  const file = path.join(process.cwd(), 'seed/frameworks/KSIA_Level_3_V2_Certification_Readiness_Tracker.xlsx');
  const parsed = await parseFrameworkXlsx(await readFile(file));
  const res = await commitFramework({ code: 'KSIA-L3-V2', name: 'KSIA Level 3 V2', version: '2026-11' }, parsed);
  return res.frameworkId;
}

export async function lastOtp(email: string): Promise<string | null> {
  try {
    const lines = (await readFile(DEV_OUTBOX, 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
    const mine = lines.filter((l) => l.to === email);
    const m = mine.at(-1)?.text.match(/\b(\d{6})\b/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}
