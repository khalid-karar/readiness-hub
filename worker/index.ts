import cron from 'node-cron';
import { spawn } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getEnv } from '@/lib/env';
import { writeSnapshots } from '@/lib/services/dashboard';
import { sendDailyDigests } from '@/lib/services/digest';
import { getPool } from '@/lib/db';

const TZ = 'Asia/Riyadh';
const log = (m: string) => console.log(`[worker ${new Date().toISOString()}] ${m}`);

async function guarded(name: string, fn: () => Promise<unknown>) {
  try { log(`${name} start`); const r = await fn(); log(`${name} ok ${r ?? ''}`); }
  catch (e) { console.error(`[worker] ${name} failed`, e); }
}

export async function backupDatabase(): Promise<string> {
  const env = getEnv();
  const file = `/tmp/rh-${Date.now()}.dump`;
  await new Promise<void>((resolve, reject) => {
    const p = spawn('pg_dump', ['--format=custom', '--no-owner', '--file', file, env.DATABASE_URL], { stdio: 'inherit' });
    p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`pg_dump exit ${c}`))));
  });
  const key = `db/${new Date().toISOString().slice(0, 10)}.dump`;
  if (env.STORAGE_DRIVER === 's3') {
    const s3 = new S3Client({ region: env.S3_REGION, endpoint: env.S3_ENDPOINT, forcePathStyle: true, credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! } });
    await s3.send(new PutObjectCommand({ Bucket: env.S3_BUCKET_BACKUPS, Key: key, Body: await readFile(file) }));
  }
  await rm(file, { force: true });
  return key;
}

function main() {
  getEnv(); // fail fast on bad configuration
  cron.schedule('30 0 * * *', () => guarded('snapshots', writeSnapshots), { timezone: TZ });
  cron.schedule('30 7 * * *', () => guarded('digest', sendDailyDigests), { timezone: TZ });
  cron.schedule('0 2 * * *', () => guarded('backup', backupDatabase), { timezone: TZ });
  log('scheduled: snapshots 00:30, digest 07:30, backup 02:00 (Asia/Riyadh)');
  const stop = async () => { await getPool().end().catch(() => {}); process.exit(0); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
  void guarded('snapshots (startup)', writeSnapshots);
}
if (process.argv[1]?.endsWith('worker/index.ts') || process.argv[1]?.endsWith('worker/index.js')) main();
