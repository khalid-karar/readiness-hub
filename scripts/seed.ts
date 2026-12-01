import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getPool } from '@/lib/db';
import { parseFrameworkXlsx } from '@/lib/import/framework-xlsx';
import { commitFramework } from '@/lib/import/commit';
import { ensureBootstrapAdmin } from '@/lib/admins';

async function main() {
  const file = path.join(process.cwd(), 'seed/frameworks/KSIA_Level_3_V2_Certification_Readiness_Tracker.xlsx');
  const parsed = await parseFrameworkXlsx(await readFile(file));
  if (parsed.warnings.length) console.warn('warnings:', parsed.warnings);
  const res = await commitFramework({ code: 'KSIA-L3-V2', name: 'KSIA Level 3 V2', version: '2026-11', description: 'Source: BJ-KSIA-MASTER-INDEX-2026-V1.0' }, parsed);
  console.log(`framework KSIA-L3-V2: ${parsed.domains.length} domains, ${res.created} created, ${res.updated} updated`);
  const admin = await ensureBootstrapAdmin();
  if (admin) console.log(`bootstrap admin created: ${admin}`);
  await getPool().end();
}
main().catch((e) => { console.error(e); process.exit(1); });
