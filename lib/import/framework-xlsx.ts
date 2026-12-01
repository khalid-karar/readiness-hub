import ExcelJS from 'exceljs';
import type { ItemKind, ItScope } from '@/lib/db/schema';

export type ParsedDomain = { number: number; name: string };
export type ParsedRequirement = {
  kind: ItemKind;
  domainNumber: number | null;
  ref: string | null;
  title: string;
  docType: string | null;
  classification: string | null;
  itScope: ItScope;
  relatedFrameworks: string | null;
  defaultOwner: string | null;
  screenshotsRequired: boolean;
  mgmtApprovalRequired: boolean;
  issuer: string | null;
  system: string | null;
  guidance: string | null;
  sortOrder: number;
};
export type ParsedFramework = { domains: ParsedDomain[]; requirements: ParsedRequirement[]; warnings: string[] };

const SHEETS = { master: 'Master Readiness Tracker', certs: 'External Certificates', evidence: 'Screenshots & Evidence' };

function text(v: ExcelJS.CellValue): string | null {
  if (v === null || v === undefined) return null;
  const raw = typeof v === 'object' && v !== null && 'richText' in v ? v.richText.map((r) => r.text).join('') : typeof v === 'object' && v !== null && 'text' in v ? String((v as { text: unknown }).text) : String(v);
  const s = raw.replace(/\s+/g, ' ').trim();
  return s === '' ? null : s;
}

const yes = (v: string | null) => (v ?? '').toLowerCase().startsWith('yes');

export function mapItScope(v: string | null): ItScope {
  const s = (v ?? '').toLowerCase().replace(/[–—]/g, '-').trim();
  if (s.startsWith('yes') && s.includes('ot')) return 'IT_OT';
  if (s.startsWith('yes')) return 'IT';
  if (s.includes('ot')) return 'OT';
  if (s.startsWith('supporting')) return 'SUPPORTING';
  return 'NON_IT';
}

/** "7 – Identity & Access Management" -> {7, "Identity & Access Management"} */
export function parseDomain(v: string | null): ParsedDomain | null {
  const m = v?.match(/^(\d+)\s*[–—-]\s*(.+)$/);
  return m ? { number: Number(m[1]), name: m[2].trim() } : null;
}

/** "7.1–7.6" -> 7, "15.11" -> 15 */
export function domainFromRef(v: string | null): number | null {
  const m = v?.match(/^(\d+)/);
  return m ? Number(m[1]) : null;
}

function rowsOf(ws: ExcelJS.Worksheet): { header: Map<string, number>; rows: ExcelJS.Row[] } {
  const header = new Map<string, number>();
  ws.getRow(1).eachCell((cell, col) => {
    const t = text(cell.value);
    if (t) header.set(t.toLowerCase(), col);
  });
  const rows: ExcelJS.Row[] = [];
  ws.eachRow((row, n) => { if (n > 1) rows.push(row); });
  return { header, rows };
}

function col(header: Map<string, number>, starts: string): number | undefined {
  for (const [k, v] of header) if (k.startsWith(starts.toLowerCase())) return v;
  return undefined;
}

export async function parseFrameworkXlsx(data: ArrayBuffer | Buffer): Promise<ParsedFramework> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data as ArrayBuffer);
  const warnings: string[] = [];
  const domains = new Map<number, ParsedDomain>();
  const requirements: ParsedRequirement[] = [];
  let order = 0;
  const get = (row: ExcelJS.Row, c: number | undefined) => (c ? text(row.getCell(c).value) : null);

  const master = wb.getWorksheet(SHEETS.master);
  if (!master) warnings.push(`Sheet "${SHEETS.master}" not found.`);
  else {
    const { header, rows } = rowsOf(master);
    const c = {
      id: col(header, 'id'), domain: col(header, 'ksia domain') ?? col(header, 'domain'), ref: col(header, 'question ref'),
      title: col(header, 'required document'), type: col(header, 'document type'), cls: col(header, 'classification'),
      it: col(header, 'it-related'), rel: col(header, 'related framework'), owner: col(header, 'responsible owner'),
      shots: col(header, 'screenshots required'), mgmt: col(header, 'management approval'), notes: col(header, 'notes'),
    };
    for (const row of rows) {
      const title = get(row, c.title);
      if (!title) continue;
      const d = parseDomain(get(row, c.domain));
      if (d) domains.set(d.number, d);
      else warnings.push(`Master row ${row.number}: unparseable domain "${get(row, c.domain)}".`);
      requirements.push({
        kind: 'DOCUMENT', domainNumber: d?.number ?? null, ref: get(row, c.ref), title,
        docType: get(row, c.type), classification: get(row, c.cls), itScope: mapItScope(get(row, c.it)),
        relatedFrameworks: get(row, c.rel), defaultOwner: get(row, c.owner),
        screenshotsRequired: yes(get(row, c.shots)), mgmtApprovalRequired: yes(get(row, c.mgmt)),
        issuer: null, system: null, guidance: get(row, c.notes), sortOrder: order++,
      });
    }
  }

  const certs = wb.getWorksheet(SHEETS.certs);
  if (certs) {
    const { header, rows } = rowsOf(certs);
    const c = { n: col(header, '#'), title: col(header, 'certificate'), issuer: col(header, 'issuer'), purpose: col(header, 'purpose'), cls: col(header, 'classification'), notes: col(header, 'notes') };
    for (const row of rows) {
      const title = get(row, c.title);
      if (!title) continue;
      const n = get(row, c.n) ?? String(order);
      requirements.push({
        kind: 'CERTIFICATE', domainNumber: null, ref: `CERT-${n.padStart(2, '0')}`, title,
        docType: null, classification: get(row, c.cls), itScope: 'SUPPORTING',
        relatedFrameworks: get(row, c.purpose), defaultOwner: null,
        screenshotsRequired: false, mgmtApprovalRequired: false,
        issuer: get(row, c.issuer), system: null, guidance: get(row, c.notes), sortOrder: order++,
      });
    }
  } else warnings.push(`Sheet "${SHEETS.certs}" not found.`);

  const ev = wb.getWorksheet(SHEETS.evidence);
  if (ev) {
    const { header, rows } = rowsOf(ev);
    const c = { dom: col(header, 'domain'), sys: col(header, 'system'), title: col(header, 'required screenshot'), notes: col(header, 'notes') };
    for (const row of rows) {
      const title = get(row, c.title);
      if (!title) continue;
      const ref = get(row, c.dom);
      requirements.push({
        kind: 'TECH_EVIDENCE', domainNumber: domainFromRef(ref), ref, title,
        docType: 'Screenshot / technical evidence', classification: null, itScope: 'IT',
        relatedFrameworks: null, defaultOwner: null, screenshotsRequired: true, mgmtApprovalRequired: false,
        issuer: null, system: get(row, c.sys), guidance: get(row, c.notes), sortOrder: order++,
      });
    }
  } else warnings.push(`Sheet "${SHEETS.evidence}" not found.`);

  for (const r of requirements) {
    if (r.domainNumber !== null && !domains.has(r.domainNumber)) {
      warnings.push(`Requirement "${r.title}" references domain ${r.domainNumber}, which has no name in the master sheet.`);
      domains.set(r.domainNumber, { number: r.domainNumber, name: `Domain ${r.domainNumber}` });
    }
  }
  return { domains: [...domains.values()].sort((a, b) => a.number - b.number), requirements, warnings };
}
