import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { audit } from '@/lib/audit';
import { hit } from '@/lib/rate-limit';
import { sendMail } from '@/lib/email';

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const SESSION_ABSOLUTE_MS = 12 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;
export const SESSION_COOKIE = 'rh_session';

const emailSchema = z.string().trim().toLowerCase().email().max(254);

export function sha(value: string, pepper: string): string {
  return createHash('sha256').update(`${pepper}:${value}`).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function normalizeEmail(raw: string): string | null {
  const r = emailSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/** Always resolves without revealing whether the email is registered. */
export async function requestOtp(rawEmail: string, ip: string | null): Promise<void> {
  const email = normalizeEmail(rawEmail);
  if (!email) return;
  const db = getDb();
  const okEmail = await hit(`otp:email:${email}`, 3, 900);
  const okIp = await hit(`otp:ip:${ip ?? 'unknown'}`, 10, 900);
  if (!okEmail || !okIp) {
    await audit({ entityType: 'auth', action: 'auth.otp_rate_limited', diff: { email }, ip });
    return;
  }
  const [admin] = await db.select().from(schema.admins).where(eq(schema.admins.email, email));
  if (!admin || !admin.isActive) {
    await audit({ entityType: 'auth', action: 'auth.otp_unknown_email', diff: { email }, ip });
    return;
  }
  const now = new Date();
  await db
    .update(schema.otpCodes)
    .set({ consumedAt: now })
    .where(and(eq(schema.otpCodes.email, email), isNull(schema.otpCodes.consumedAt)));
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await db.insert(schema.otpCodes).values({
    email,
    codeHash: sha(code, getEnv().OTP_PEPPER),
    expiresAt: new Date(now.getTime() + OTP_TTL_MS),
    ip,
  });
  await sendMail({
    to: email,
    subject: 'Your Readiness Hub sign-in code',
    text: `Your sign-in code is ${code}. It expires in 10 minutes. If you did not request it, ignore this email.`,
  });
  await audit({ actorId: admin.id, entityType: 'auth', entityId: admin.id, action: 'auth.otp_requested', ip });
}

export type VerifyResult = { ok: true; token: string; expiresAt: Date } | { ok: false };

export async function verifyOtp(rawEmail: string, rawCode: string, ip: string | null, userAgent: string | null): Promise<VerifyResult> {
  const email = normalizeEmail(rawEmail);
  const code = rawCode.replace(/\s+/g, '');
  if (!email || !/^\d{6}$/.test(code)) return { ok: false };
  if (!(await hit(`verify:ip:${ip ?? 'unknown'}`, 20, 900))) {
    await audit({ entityType: 'auth', action: 'auth.verify_rate_limited', diff: { email }, ip });
    return { ok: false };
  }
  const db = getDb();
  const now = new Date();
  const [row] = await db
    .select()
    .from(schema.otpCodes)
    .where(and(eq(schema.otpCodes.email, email), isNull(schema.otpCodes.consumedAt), gt(schema.otpCodes.expiresAt, now)))
    .orderBy(desc(schema.otpCodes.createdAt))
    .limit(1);
  if (!row) return { ok: false };

  const attempts = row.attempts + 1;
  const matches = safeEqual(row.codeHash, sha(code, getEnv().OTP_PEPPER));
  await db
    .update(schema.otpCodes)
    .set({ attempts, consumedAt: matches || attempts >= OTP_MAX_ATTEMPTS ? now : null })
    .where(and(eq(schema.otpCodes.id, row.id), isNull(schema.otpCodes.consumedAt)));
  if (!matches || row.attempts >= OTP_MAX_ATTEMPTS) {
    await audit({ entityType: 'auth', action: attempts >= OTP_MAX_ATTEMPTS ? 'auth.otp_locked' : 'auth.otp_failed', diff: { email }, ip });
    return { ok: false };
  }

  const [admin] = await db.select().from(schema.admins).where(eq(schema.admins.email, email));
  if (!admin || !admin.isActive) return { ok: false };

  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + SESSION_ABSOLUTE_MS);
  await db.insert(schema.sessions).values({
    tokenHash: sha(token, getEnv().SESSION_PEPPER),
    adminId: admin.id,
    expiresAt,
    ip,
    userAgent: userAgent?.slice(0, 300) ?? null,
  });
  await db.update(schema.admins).set({ lastLoginAt: now }).where(eq(schema.admins.id, admin.id));
  await audit({ actorId: admin.id, entityType: 'auth', entityId: admin.id, action: 'auth.login', ip });
  return { ok: true, token, expiresAt };
}

export type SessionAdmin = { id: string; email: string; name: string; sessionId: string };

export async function getAdminByToken(token: string | undefined): Promise<SessionAdmin | null> {
  if (!token) return null;
  const db = getDb();
  const now = new Date();
  const [row] = await db
    .select({
      sessionId: schema.sessions.id,
      lastSeenAt: schema.sessions.lastSeenAt,
      id: schema.admins.id,
      email: schema.admins.email,
      name: schema.admins.name,
    })
    .from(schema.sessions)
    .innerJoin(schema.admins, eq(schema.admins.id, schema.sessions.adminId))
    .where(
      and(
        eq(schema.sessions.tokenHash, sha(token, getEnv().SESSION_PEPPER)),
        isNull(schema.sessions.revokedAt),
        gt(schema.sessions.expiresAt, now),
        gt(schema.sessions.lastSeenAt, new Date(now.getTime() - SESSION_IDLE_MS)),
        eq(schema.admins.isActive, true),
      ),
    );
  if (!row) return null;
  if (now.getTime() - row.lastSeenAt.getTime() > 60_000) {
    await db.update(schema.sessions).set({ lastSeenAt: now }).where(eq(schema.sessions.id, row.sessionId));
  }
  return { id: row.id, email: row.email, name: row.name, sessionId: row.sessionId };
}

export async function revokeSession(sessionId: string): Promise<void> {
  await getDb().update(schema.sessions).set({ revokedAt: new Date() }).where(eq(schema.sessions.id, sessionId));
}

export async function revokeAllSessions(adminId: string): Promise<void> {
  await getDb()
    .update(schema.sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.sessions.adminId, adminId), isNull(schema.sessions.revokedAt)));
}
