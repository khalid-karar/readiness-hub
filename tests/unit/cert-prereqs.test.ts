import { describe, expect, it } from 'vitest';
import { certPrereqs, type PrereqItem } from '@/lib/cert-prereqs';

const it_ = (id: string, kind: string, title: string, status: PrereqItem['status']): PrereqItem => ({ id, kind, title, status });

describe('certPrereqs', () => {
  const items = [
    it_('1', 'DOCUMENT', 'Comprehensive Hardware and Data Assets Inventory', 'APPROVED'),
    it_('2', 'DOCUMENT', 'System Hardening Baselines (CIS)', 'IN_PROGRESS'),
    it_('3', 'DOCUMENT', 'Periodic Vulnerability Scan Reports', 'NOT_APPLICABLE'),
    it_('4', 'CERTIFICATE', 'ISO/IEC 27001:2022 – Information Security Management System', 'NOT_STARTED'),
    it_('5', 'CERTIFICATE', 'Vulnerability Assessment & Penetration Testing (VAPT) Report', 'NOT_STARTED'),
    it_('6', 'CERTIFICATE', 'Independent External Cybersecurity Audit Report', 'NOT_STARTED'),
  ];
  it('counts approved and not-applicable as done, the rest as blockers', () => {
    const r = certPrereqs({ title: 'Vulnerability Assessment & Penetration Testing (VAPT) Report' }, items)!;
    expect(r.total).toBe(3); expect(r.done).toBe(2); expect(r.blockers).toBe(1);
    expect(r.list.find((p) => p.itemId === '2')?.done).toBe(false);
  });
  it('lets the independent audit depend on other certificates', () => {
    const r = certPrereqs({ title: 'Independent External Cybersecurity Audit Report' }, items)!;
    expect(r.list.map((p) => p.itemId)).toEqual(['4', '5']);
    expect(r.blockers).toBe(2);
  });
  it('returns null for unknown certificates and skips prerequisites missing from the tracker', () => {
    expect(certPrereqs({ title: 'Something else' }, items)).toBeNull();
    expect(certPrereqs({ title: 'Public SSL/TLS Certificates' }, items)!.total).toBe(0);
  });
});
