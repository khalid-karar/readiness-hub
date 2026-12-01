'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requestOtp, verifyOtp, SESSION_COOKIE, normalizeEmail } from '@/lib/auth';
import { getEnv } from '@/lib/env';

async function ip(): Promise<string | null> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || null;
}

export async function requestCodeAction(formData: FormData): Promise<void> {
  const raw = String(formData.get('email') ?? '');
  await requestOtp(raw, await ip());
  // Same response whether or not the email is registered.
  redirect(`/login/verify?email=${encodeURIComponent(normalizeEmail(raw) ?? raw)}`);
}

export async function verifyCodeAction(formData: FormData): Promise<void> {
  const email = String(formData.get('email') ?? '');
  const code = String(formData.get('code') ?? '');
  const h = await headers();
  const res = await verifyOtp(email, code, await ip(), h.get('user-agent'));
  if (!res.ok) redirect(`/login/verify?email=${encodeURIComponent(email)}&error=1`);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, res.token, {
    httpOnly: true,
    secure: getEnv().APP_URL.startsWith('https://'),
    sameSite: 'lax',
    path: '/',
    expires: res.expiresAt,
  });
  redirect('/');
}
