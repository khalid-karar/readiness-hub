import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb, getPool, schema } from '@/lib/db';
import { getAdminByToken, requestOtp, verifyOtp } from '@/lib/auth';
import { createAdmin, deactivateAdmin, reactivateAdmin } from '@/lib/admins';
import { lastOtp, resetDb } from '../helpers/db';

const EMAIL = 'boss@example.com';
beforeEach(async () => { await resetDb(); await createAdmin(null, EMAIL, 'Boss'); });

describe('email OTP', () => {
  it('signs in with the emailed code and creates a session', async () => {
    await requestOtp(EMAIL, '1.1.1.1');
    const code = await lastOtp(EMAIL);
    expect(code).toMatch(/^\d{6}$/);
    const r = await verifyOtp(EMAIL, code!, '1.1.1.1', 'jest');
    expect(r.ok).toBe(true);
    if (r.ok) expect((await getAdminByToken(r.token))?.email).toBe(EMAIL);
  });

  it('stores only a hash, never the code', async () => {
    await requestOtp(EMAIL, '1.1.1.1');
    const code = (await lastOtp(EMAIL))!;
    const { rows } = await getPool().query('select code_hash from otp_codes');
    expect(rows[0].code_hash).not.toContain(code);
    expect(rows[0].code_hash).toHaveLength(64);
  });

  it('does not send mail for unknown or deactivated emails and does not reveal it', async () => {
    await requestOtp('nobody@example.com', '1.1.1.1');
    expect(await lastOtp('nobody@example.com')).toBeNull();
  });

  it('rejects a wrong code, and the code is invalidated after 5 attempts', async () => {
    await requestOtp(EMAIL, '2.2.2.2');
    const good = (await lastOtp(EMAIL))!;
    const wrong = good === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await verifyOtp(EMAIL, wrong, '2.2.2.2', null)).ok).toBe(false);
    expect((await verifyOtp(EMAIL, good, '2.2.2.2', null)).ok).toBe(false);
  });

  it('a code works only once', async () => {
    await requestOtp(EMAIL, '3.3.3.3');
    const code = (await lastOtp(EMAIL))!;
    expect((await verifyOtp(EMAIL, code, '3.3.3.3', null)).ok).toBe(true);
    expect((await verifyOtp(EMAIL, code, '3.3.3.3', null)).ok).toBe(false);
  });

  it('a new request invalidates the previous code', async () => {
    await requestOtp(EMAIL, '4.4.4.4');
    const first = (await lastOtp(EMAIL))!;
    await requestOtp(EMAIL, '4.4.4.4');
    const second = (await lastOtp(EMAIL))!;
    if (first !== second) expect((await verifyOtp(EMAIL, first, '4.4.4.4', null)).ok).toBe(false);
    expect((await verifyOtp(EMAIL, second, '4.4.4.4', null)).ok).toBe(true);
  });

  it('rejects an expired code', async () => {
    await requestOtp(EMAIL, '5.5.5.5');
    const code = (await lastOtp(EMAIL))!;
    await getPool().query("update otp_codes set expires_at = now() - interval '1 minute'");
    expect((await verifyOtp(EMAIL, code, '5.5.5.5', null)).ok).toBe(false);
  });

  it('limits OTP requests to 3 per email per 15 minutes', async () => {
    for (let i = 0; i < 5; i++) await requestOtp(EMAIL, `9.9.9.${i}`);
    const { rows } = await getPool().query('select count(*)::int as n from otp_codes');
    expect(rows[0].n).toBe(3);
  });

  it('never writes OTP codes into the audit log', async () => {
    await requestOtp(EMAIL, '6.6.6.6');
    const code = (await lastOtp(EMAIL))!;
    await verifyOtp(EMAIL, code, '6.6.6.6', null);
    const { rows } = await getPool().query('select diff::text as d from activity_log');
    for (const r of rows) expect(r.d ?? '').not.toContain(code);
  });
});

describe('sessions and admin management', () => {
  async function login(email: string, ip: string) {
    await requestOtp(email, ip);
    const r = await verifyOtp(email, (await lastOtp(email))!, ip, null);
    if (!r.ok) throw new Error('login failed');
    return r.token;
  }

  it('deactivating an admin revokes their sessions immediately', async () => {
    await createAdmin(null, 'two@example.com', 'Two');
    const token = await login('two@example.com', '7.7.7.7');
    expect(await getAdminByToken(token)).not.toBeNull();
    const [boss] = await getDb().select().from(schema.admins).where(eq(schema.admins.email, EMAIL));
    const [two] = await getDb().select().from(schema.admins).where(eq(schema.admins.email, 'two@example.com'));
    expect((await deactivateAdmin(boss.id, two.id)).ok).toBe(true);
    expect(await getAdminByToken(token)).toBeNull();
    const before = (await getPool().query('select count(*)::int as n from otp_codes')).rows[0].n;
    await requestOtp('two@example.com', '7.7.7.8');
    expect((await getPool().query('select count(*)::int as n from otp_codes')).rows[0].n).toBe(before);
    expect((await reactivateAdmin(boss.id, two.id)).ok).toBe(true);
  });

  it('cannot deactivate yourself or the last active admin', async () => {
    const [boss] = await getDb().select().from(schema.admins).where(eq(schema.admins.email, EMAIL));
    expect((await deactivateAdmin(boss.id, boss.id)).ok).toBe(false);
    await createAdmin(boss.id, 'two@example.com', 'Two');
    const [two] = await getDb().select().from(schema.admins).where(eq(schema.admins.email, 'two@example.com'));
    expect((await deactivateAdmin(two.id, boss.id)).ok).toBe(true);
    expect((await deactivateAdmin(two.id, boss.id)).ok).toBe(true); // already inactive: no-op
    const res = await deactivateAdmin(boss.id, two.id);
    expect(res.ok).toBe(false);
  });

  it('idle sessions expire after 2 hours', async () => {
    const token = await login(EMAIL, '8.8.8.8');
    await getPool().query("update sessions set last_seen_at = now() - interval '3 hours'");
    expect(await getAdminByToken(token)).toBeNull();
  });

  it('rejects duplicate admin emails case-insensitively', async () => {
    expect((await createAdmin(null, 'BOSS@example.com', 'Dup')).ok).toBe(false);
  });
});
