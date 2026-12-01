import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { getDb, getPool } from '@/lib/db';

async function main() {
  await migrate(getDb(), { migrationsFolder: './drizzle' });
  console.log('migrations applied');
  await getPool().end();
}
main().catch((e) => { console.error(e); process.exit(1); });
