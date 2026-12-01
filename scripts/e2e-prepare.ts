// Resets the e2e database, applies migrations, seeds KSIA, creates the bootstrap admin.
import { readFile } from 'node:fs/promises';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { getDb, getPool } from '@/lib/db';
import { parseFrameworkXlsx } from '@/lib/import/framework-xlsx';
import { commitFramework } from '@/lib/import/commit';
import { createAdmin } from '@/lib/admins';

async function main() {
  const pool = getPool();
  const { rows } = await pool.query("select tablename from pg_tables where schemaname = 'public'");
  if (rows.length) await pool.query(`truncate ${rows.map((r) => `"${r.tablename}"`).join(', ')} restart identity cascade`);
  await migrate(getDb(), { migrationsFolder: './drizzle' });
  const parsed = await parseFrameworkXlsx(await readFile('seed/frameworks/KSIA_Level_3_V2_Certification_Readiness_Tracker.xlsx'));
  await commitFramework({ code: 'KSIA-L3-V2', name: 'KSIA Level 3 V2', version: '2026-11' }, parsed);
  await createAdmin(null, 'owner@example.com', 'Owner');
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
