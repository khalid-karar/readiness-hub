import nodemailer from 'nodemailer';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { getEnv } from '@/lib/env';

export type Mail = { to: string; subject: string; text: string };

/** Local dev outbox, read by tests. The dev driver is rejected in production by lib/env. */
export const DEV_OUTBOX = path.join(process.cwd(), '.dev-outbox', 'mail.jsonl');

export async function sendMail(mail: Mail): Promise<void> {
  const env = getEnv();
  if (env.EMAIL_DRIVER === 'dev') {
    await mkdir(path.dirname(DEV_OUTBOX), { recursive: true });
    await appendFile(DEV_OUTBOX, JSON.stringify({ ...mail, at: new Date().toISOString() }) + '\n');
    return;
  }
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  await transport.sendMail({ from: env.SMTP_FROM, ...mail });
}
