import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export default async function setup() {
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL ?? 'postgresql://rh:rh@localhost:5432/rh_test' });
  await migrate(drizzle(pool), { migrationsFolder: './drizzle' });
  await pool.end();
}
