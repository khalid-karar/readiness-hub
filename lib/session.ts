import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAdminByToken, SESSION_COOKIE, type SessionAdmin } from '@/lib/auth';

export const getCurrentAdmin = cache(async (): Promise<SessionAdmin | null> => {
  const jar = await cookies();
  return getAdminByToken(jar.get(SESSION_COOKIE)?.value);
});

/** First line of defense for every server component, action and route handler. */
export async function requireAdmin(): Promise<SessionAdmin> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect('/login');
  return admin;
}

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || null;
}

/** Reject cross-site mutations: Origin must match the app host when present. */
export async function assertSameOrigin(): Promise<void> {
  const h = await headers();
  const origin = h.get('origin');
  if (!origin) return;
  const host = h.get('x-forwarded-host') ?? h.get('host');
  if (!host || new URL(origin).host !== host) throw new Error('Cross-origin request blocked');
}
