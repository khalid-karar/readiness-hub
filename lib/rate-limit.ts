import { and, count, eq, gt } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';

/**
 * DB-backed sliding window. Records a hit and returns true while the caller is within `limit`
 * hits per `windowSec`. Returns false once the limit is exceeded.
 */
export async function hit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const db = getDb();
  await db.insert(schema.rateHits).values({ key });
  const since = new Date(Date.now() - windowSec * 1000);
  const [row] = await db
    .select({ n: count() })
    .from(schema.rateHits)
    .where(and(eq(schema.rateHits.key, key), gt(schema.rateHits.at, since)));
  return (row?.n ?? 0) <= limit;
}
