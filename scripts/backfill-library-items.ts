// One-off: adds the library's ADDED items (SUP-xx) to engagements created before they were trackable.
import { getDb, getPool, schema } from '@/lib/db';
import { ensureLibraryItems } from '@/lib/library';

async function main() {
  const rows = await getDb().select({ id: schema.engagements.id }).from(schema.engagements);
  let total = 0;
  for (const r of rows) total += await ensureLibraryItems(r.id);
  console.log(`engagements: ${rows.length}, items added: ${total}`);
  await getPool().end();
}
main().catch((e) => { console.error(e); process.exit(1); });
