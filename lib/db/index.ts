import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type DB = NodePgDatabase<typeof schema>;

const g = globalThis as unknown as { __rhPool?: Pool; __rhDb?: DB };

export function getPool(): Pool {
  if (!g.__rhPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    g.__rhPool = new Pool({ connectionString: url, max: 10 });
  }
  return g.__rhPool;
}

/** Lazy so `next build` works without a database. */
export function getDb(): DB {
  if (!g.__rhDb) g.__rhDb = drizzle(getPool(), { schema });
  return g.__rhDb;
}

export { schema };
