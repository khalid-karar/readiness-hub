import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { expect, type Page } from '@playwright/test';

export function otpFor(email: string): string {
  const lines = readFileSync('.dev-outbox/mail.jsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const mine = lines.filter((l) => l.to === email);
  const m = mine.at(-1)?.text.match(/\b(\d{6})\b/);
  if (!m) throw new Error(`no OTP for ${email}`);
  return m[1];
}

async function resetRateLimits() {
  const c = new Client({ connectionString: process.env.E2E_DATABASE_URL ?? 'postgresql://rh:rh@localhost:5432/rh_e2e' });
  await c.connect();
  try { await c.query('delete from rate_hits'); } finally { await c.end(); }
}

export async function signIn(page: Page, email: string) {
  await resetRateLimits();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
  await page.getByLabel('6-digit code').fill(otpFor(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
}
