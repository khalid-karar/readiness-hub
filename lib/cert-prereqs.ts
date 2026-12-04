// Prerequisites for external certificates (derived from engagement items; no stored state).
// Rules match certificate titles and prerequisite item titles by regex, so they work for any
// framework that uses similar wording. Not readiness math: this only reports what is blocking.
import type { ItemStatus } from '@/lib/db/schema';

export type PrereqItem = { id: string; kind: string; title: string; status: ItemStatus };
export type PrereqRule = { cert: RegExp; needs: RegExp[]; certNeeds?: RegExp[] };

export const CERT_PREREQ_RULES: PrereqRule[] = [
  { cert: /ISO\/IEC 27001/i, needs: [/Approved Cybersecurity Policy/i, /Risk Assessment Methodology/i, /Risk Register/i, /Risk Treatment Plan/i, /Applicable Laws/i, /Steering Committee/i, /Annual Audit Plan/i] },
  { cert: /ISO 22301/i, needs: [/Business Continuity & Disaster Recovery Policy/i, /Business Continuity Testing/i, /Business Continuity and Recovery Review/i, /Recovery Drills/i, /Backup Restoration Test/i, /Critical Services Catalog/i] },
  { cert: /Vulnerability Assessment & Penetration/i, needs: [/Hardware and Data Assets Inventory/i, /Network Infrastructure Diagram/i, /Hardening Baselines/i, /Periodic Vulnerability Scan/i, /Remediation Tracking/i] },
  { cert: /SOC\/SIEM/i, needs: [/Log Management Policy/i, /NTP Time/i, /SIEM Dashboards/i, /Incident Management Policy/i, /Incident Response and Escalation/i, /Hardware and Data Assets Inventory/i] },
  { cert: /FM200|Novec/i, needs: [/Physical Security Policy/i, /Maintenance Reports/i] },
  { cert: /Cloud provider compliance/i, needs: [/Cloud Security Policy/i, /Cloud Assets and Services Inventory/i, /Third-Party Security Policy/i, /Supplier Risk Assessment/i] },
  { cert: /SSL\/TLS/i, needs: [/Cryptography and Key Management Policy/i, /Digital Certificates and Encryption Keys Register/i, /Secure Transfer Protocol/i] },
  { cert: /software and system vendor licenses/i, needs: [/Approved Software Inventory/i, /Hardware and Data Assets Inventory/i] },
  { cert: /Independent External Cybersecurity Audit/i, needs: [/Annual Audit Plan/i, /Compliance Gap Assessment/i, /Applicable Laws/i], certNeeds: [/ISO\/IEC 27001/i, /Vulnerability Assessment & Penetration/i] },
  { cert: /background check/i, needs: [/background check forms/i, /Non-Disclosure Agreements/i] },
];

export type Prereq = { label: string; itemId: string | null; status: ItemStatus | null; done: boolean };
export type CertPrereqs = { total: number; done: number; blockers: number; list: Prereq[] };

const satisfied = (s: ItemStatus) => s === 'APPROVED' || s === 'NOT_APPLICABLE';

export function certPrereqs(cert: { title: string }, items: PrereqItem[]): CertPrereqs | null {
  const rule = CERT_PREREQ_RULES.find((r) => r.cert.test(cert.title));
  if (!rule) return null;
  const list: Prereq[] = [];
  for (const re of rule.needs) {
    const hit = items.find((i) => i.kind !== 'CERTIFICATE' && re.test(i.title));
    if (hit) list.push({ label: hit.title, itemId: hit.id, status: hit.status, done: satisfied(hit.status) });
  }
  for (const re of rule.certNeeds ?? []) {
    const hit = items.find((i) => i.kind === 'CERTIFICATE' && re.test(i.title));
    if (hit) list.push({ label: hit.title, itemId: hit.id, status: hit.status, done: satisfied(hit.status) });
  }
  const done = list.filter((p) => p.done).length;
  return { total: list.length, done, blockers: list.length - done, list };
}
