import { describe, expect, it } from 'vitest';
import { computeReadiness, certificateHealth, type ReadinessItem } from '@/lib/readiness';

const item = (status: ReadinessItem['status'], extra: Partial<ReadinessItem> = {}): ReadinessItem => ({
  status, kind: 'DOCUMENT', itScope: 'IT', domainNumber: 1, domainName: 'Governance', ...extra,
});

describe('computeReadiness', () => {
  it('handles an empty engagement', () => {
    const r = computeReadiness([]);
    expect(r.applicable).toBe(0);
    expect(r.readiness).toBe(0);
    expect(r.approvedPct).toBe(0);
  });
  it('handles all Not Applicable without dividing by zero', () => {
    const r = computeReadiness([item('NOT_APPLICABLE'), item('NOT_APPLICABLE')]);
    expect(r.applicable).toBe(0);
    expect(r.readiness).toBe(0);
  });
  it('weights statuses and excludes Not Applicable from the denominator', () => {
    const r = computeReadiness([item('APPROVED'), item('READY_FOR_REVIEW'), item('IN_PROGRESS'), item('NOT_STARTED'), item('NOT_APPLICABLE')]);
    expect(r.applicable).toBe(4);
    expect(r.readiness).toBe(53.8); // (1 + .75 + .4 + 0) / 4
    expect(r.approvedPct).toBe(25);
  });
  it('splits by domain, kind and scope', () => {
    const r = computeReadiness([
      item('APPROVED', { domainNumber: 2, domainName: 'Risk' }),
      item('NOT_STARTED', { domainNumber: 1 }),
      item('APPROVED', { kind: 'CERTIFICATE', domainNumber: null, domainName: null, itScope: 'OT' }),
    ]);
    expect(r.byDomain.map((d) => d.number)).toEqual([1, 2]);
    expect(r.byDomain[1].readiness).toBe(100);
    expect(r.byKind.CERTIFICATE.applicable).toBe(1);
    expect(r.byScope.OT.approvedPct).toBe(100);
  });
  it('classifies certificate health', () => {
    const now = new Date('2026-12-01');
    const day = 86_400_000;
    const cert = (d: number | null, status: ReadinessItem['status'] = 'APPROVED') => item(status, { kind: 'CERTIFICATE', expiryDate: d === null ? null : new Date(now.getTime() + d * day) });
    const h = certificateHealth([cert(-1), cert(30), cert(200), cert(null), cert(10, 'NOT_APPLICABLE')], now);
    expect(h).toEqual({ expired: 1, expiring90: 1, valid: 1, noExpiry: 1 });
  });
});
