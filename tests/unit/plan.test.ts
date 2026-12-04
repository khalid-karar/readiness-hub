import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { library, type LibraryEntry } from '@/lib/library/schema';
import { buildPlan } from '@/lib/plan';

const base = { origin: 'SOURCE', domain: 1, sourceRequirement: 'x x x', intent: 'test intent', acceptance: ['criterion one', 'criterion two'], evidence: [{ name: 'Some file', format: 'PDF' }], rejectIf: ['bad thing'], clientOwner: 'CEO', ourRole: 'DRAFT', aiChecks: ['check it'] } as const;
const e = (ref: string, over: Partial<LibraryEntry>): LibraryEntry => ({ ...base, ref, kind: 'DOCUMENT', title: ref, dependsOn: [], performedBy: 'US', effortDays: 1, waitDays: 0, vendorDays: 0, operatingDays: 0, ...over } as LibraryEntry);
const start = new Date('2027-01-03T00:00:00Z');

describe('buildPlan', () => {
  const entries = [
    e('DOC-01', { effortDays: 5, fast: { waitDays: 0 }, waitDays: 5 }),
    e('SUP-02', { origin: 'ADDED', domain: 0, dependsOn: ['DOC-01'], performedBy: 'VENDOR', vendorType: 'Auditor', vendorService: 'INTERNAL_AUDIT', effortDays: 1, vendorDays: 14, operatingDays: 60 }),
    e('CERT-01', { kind: 'CERTIFICATE', domain: 0, dependsOn: ['SUP-02'], performedBy: 'VENDOR', vendorType: 'CB', vendorService: 'ISO27001_CB', effortDays: 2, vendorDays: 60 }),
    e('CERT-07', { kind: 'CERTIFICATE', domain: 0, dependsOn: ['DOC-99'], effortDays: 2 }),
  ];

  it('chains dependencies and finds the critical path', () => {
    const p = buildPlan({ entries, track: 'STANDARD', start });
    expect(p.finishDay).toBe(10 + 75 + 62);
    expect(p.criticalPath).toEqual(['DOC-01', 'SUP-02', 'CERT-01']);
    expect(p.unassigned.sort()).toEqual(['INTERNAL_AUDIT', 'ISO27001_CB']);
    expect(p.entries.find((x) => x.ref === 'CERT-07')?.startDay).toBe(0); // unknown dependency: ready at start
  });

  it('uses the chosen vendor, the fast track and the confirmed ISO running period', () => {
    const p = buildPlan({ entries, track: 'FAST', start, isoOperatingDays: 30, vendorDays: { ISO27001_CB: { days: 25, vendorName: 'CB One' }, INTERNAL_AUDIT: { days: 5, vendorName: 'Audit Co' } } });
    expect(p.finishDay).toBe(5 + (1 + 30 + 5) + (2 + 25));
    expect(p.unassigned).toEqual([]);
    const cb = p.entries.find((x) => x.ref === 'CERT-01')!;
    expect(cb.vendorName).toBe('CB One');
    expect(p.finish.toISOString().slice(0, 10)).toBe(new Date(start.getTime() + p.finishDay * 86_400_000).toISOString().slice(0, 10));
  });

  it('plans the real library without errors', () => {
    const lib = library.parse(JSON.parse(readFileSync(path.join(process.cwd(), 'seed/library/ksia-l3-v2.json'), 'utf8')));
    const p = buildPlan({ entries: lib.entries, track: 'FAST', start });
    expect(p.criticalPath.at(-1)).toMatch(/^CERT-/);
    expect(p.entries).toHaveLength(lib.entries.length);
  });
});

import { baselineOf, buildForecast } from '@/lib/plan';
describe('buildForecast', () => {
  const entries = [
    e('DOC-01', { effortDays: 10 }),
    e('CERT-01', { kind: 'CERTIFICATE', domain: 0, dependsOn: ['DOC-01'], effortDays: 20 }),
  ];
  const input = { entries, track: 'STANDARD' as const, start };
  const plan = buildPlan(input);
  const day = (n: number) => new Date(start.getTime() + n * 86_400_000);

  it('is on time when work keeps pace', () => {
    const f = buildForecast(input, plan, new Map([['DOC-01', { status: 'APPROVED', approvedAt: day(10) }]]), day(10), baselineOf(plan));
    expect(f.slipDays).toBe(0);
    expect(f.late).toEqual([]);
  });

  it('slips when an open item is past its date, and pushes dependents', () => {
    const f = buildForecast(input, plan, new Map([['DOC-01', { status: 'IN_PROGRESS' }]]), day(15), baselineOf(plan));
    expect(f.late).toEqual(['DOC-01']);
    expect(f.slipByRef.get('DOC-01')).toBe(15 + 5 - 10);
    expect(f.slipDays).toBe(15 + 5 + 20 - 30);
  });

  it('measures against the locked baseline, not the latest plan', () => {
    const base = baselineOf(plan);
    const faster = buildPlan({ ...input, entries: [e('DOC-01', { effortDays: 5 }), entries[1]!] });
    const f = buildForecast({ ...input, entries: [e('DOC-01', { effortDays: 5 }), entries[1]!] }, faster, new Map(), day(0), base);
    expect(f.slipDays).toBe(25 - 30);
  });
});
