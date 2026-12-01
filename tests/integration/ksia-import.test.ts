import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { getPool } from '@/lib/db';
import { mapItScope, parseDomain, parseFrameworkXlsx } from '@/lib/import/framework-xlsx';
import { commitFramework } from '@/lib/import/commit';
import { resetDb } from '../helpers/db';

const FILE = 'seed/frameworks/KSIA_Level_3_V2_Certification_Readiness_Tracker.xlsx';

describe('KSIA import', () => {
  beforeAll(resetDb);

  it('parses 21 domains, 76 documents, 10 certificates, 22 evidence items', async () => {
    const p = await parseFrameworkXlsx(await readFile(FILE));
    expect(p.warnings).toEqual([]);
    expect(p.domains).toHaveLength(21);
    const by = (k: string) => p.requirements.filter((r) => r.kind === k).length;
    expect([by('DOCUMENT'), by('CERTIFICATE'), by('TECH_EVIDENCE')]).toEqual([76, 10, 22]);
  });

  it('maps IT scope values and domains', () => {
    expect(mapItScope('Yes')).toBe('IT');
    expect(mapItScope('Yes – IT/OT')).toBe('IT_OT');
    expect(mapItScope('No – OT')).toBe('OT');
    expect(mapItScope('Supporting')).toBe('SUPPORTING');
    expect(mapItScope('No')).toBe('NON_IT');
    expect(parseDomain('7 – Identity & Access Management')).toEqual({ number: 7, name: 'Identity & Access Management' });
  });

  it('reads management-approval and screenshot flags', async () => {
    const p = await parseFrameworkXlsx(await readFile(FILE));
    expect(p.requirements.filter((r) => r.kind === 'DOCUMENT' && r.mgmtApprovalRequired)).toHaveLength(2);
    expect(p.requirements.filter((r) => r.kind === 'DOCUMENT' && r.screenshotsRequired)).toHaveLength(30);
  });

  it('is idempotent when committed twice', async () => {
    const p = await parseFrameworkXlsx(await readFile(FILE));
    const meta = { code: 'KSIA-L3-V2', name: 'KSIA Level 3 V2', version: '2026-11' };
    const a = await commitFramework(meta, p);
    const b = await commitFramework(meta, p);
    expect(a.created).toBe(108);
    expect(b.created).toBe(0);
    expect(b.updated).toBe(108);
    const { rows } = await getPool().query('select count(*)::int as n from requirement_templates');
    expect(rows[0].n).toBe(108);
  });
});
