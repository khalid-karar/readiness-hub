import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { library } from '@/lib/library/schema';

const raw = JSON.parse(readFileSync(path.join(process.cwd(), 'seed/library/ksia-l3-v2.json'), 'utf8'));
// Tracker sizes from the KSIA L3 V2 source workbook: 76 documents, 10 certificates, 22 tech evidence items.
const RANGE: Record<string, number> = { DOC: 76, CERT: 10, TECH: 22 };

describe('KSIA L3 V2 requirements library', () => {
  const lib = library.parse(raw);
  const refs = new Set(lib.entries.map((e) => e.ref));

  it('has unique refs', () => {
    expect(refs.size).toBe(lib.entries.length);
  });

  it('maps every source ref to a real tracker row and keeps kinds consistent', () => {
    for (const e of lib.entries) {
      const [prefix, n] = e.ref.split('-');
      if (prefix === 'SUP') { expect(e.origin).toBe('ADDED'); continue; }
      expect(Number(n)).toBeLessThanOrEqual(RANGE[prefix]!);
      expect({ ref: e.ref, kind: e.kind }).toEqual({ ref: e.ref, kind: prefix === 'DOC' ? 'DOCUMENT' : prefix === 'CERT' ? 'CERTIFICATE' : 'TECH_EVIDENCE' });
    }
  });

  it('only depends on items that exist (in the library or the tracker) and never on itself', () => {
    for (const e of lib.entries) for (const d of e.dependsOn) {
      expect(d).not.toBe(e.ref);
      const [prefix, n] = d.split('-');
      if (prefix === 'SUP') expect(refs.has(d)).toBe(true);
      else expect(Number(n)).toBeGreaterThan(0), expect(Number(n)).toBeLessThanOrEqual(RANGE[prefix!]!);
    }
  });

  it('has no dependency cycles among authored entries', () => {
    const byRef = new Map(lib.entries.map((e) => [e.ref, e]));
    const state = new Map<string, 1 | 2>();
    const visit = (r: string): void => {
      if (state.get(r) === 2) return;
      if (state.get(r) === 1) throw new Error(`cycle at ${r}`);
      state.set(r, 1);
      for (const d of byRef.get(r)?.dependsOn ?? []) if (byRef.has(d)) visit(d);
      state.set(r, 2);
    };
    for (const r of byRef.keys()) visit(r);
  });
});
