import ExcelJS from 'exceljs';
import { asc, eq, inArray } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import type { ItScope } from '@/lib/db/schema';
import { STATUS_LABEL, fmtDate } from '@/lib/ui';

const IT_LABEL: Record<ItScope, string> = { IT: 'Yes', IT_OT: 'Yes – IT/OT', OT: 'No – OT', SUPPORTING: 'Supporting', NON_IT: 'No' };
const NAVY = 'FF0B1F3A';

function styleHeader(ws: ExcelJS.Worksheet, widths: number[]) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  row.alignment = { vertical: 'middle', wrapText: true };
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: widths.length } };
}

/** Exports an engagement in the same three-sheet layout as the source tracker. */
export async function buildEngagementWorkbook(engagementId: string): Promise<{ buffer: Buffer; fileName: string } | null> {
  const db = getDb();
  const [eng] = await db
    .select({ e: schema.engagements, c: schema.clients })
    .from(schema.engagements)
    .innerJoin(schema.clients, eq(schema.clients.id, schema.engagements.clientId))
    .where(eq(schema.engagements.id, engagementId));
  if (!eng) return null;
  const items = await db.select().from(schema.items).where(eq(schema.items.engagementId, engagementId)).orderBy(asc(schema.items.sortOrder));
  const links = items.length
    ? await db
        .select({ itemId: schema.itemEvidence.itemId, fileName: schema.documentVersions.fileName })
        .from(schema.itemEvidence)
        .innerJoin(schema.documents, eq(schema.documents.id, schema.itemEvidence.documentId))
        .innerJoin(schema.documentVersions, eq(schema.documentVersions.id, schema.documents.currentVersionId))
        .where(inArray(schema.itemEvidence.itemId, items.map((i) => i.id)))
    : [];
  const filesFor = (id: string) => links.filter((l) => l.itemId === id).map((l) => l.fileName).join('; ');

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Readiness Hub';
  const readme = wb.addWorksheet('Read Me');
  readme.addRows([
    [`${eng.c.name} – ${eng.e.name}`],
    ['Exported', fmtDate(new Date())],
    ['Status values', 'Not Started | In Progress | Ready for Review | Approved | Not Applicable'],
  ]);
  readme.getRow(1).font = { bold: true, size: 14, color: { argb: NAVY } };
  readme.getColumn(1).width = 28;
  readme.getColumn(2).width = 90;

  const docs = wb.addWorksheet('Master Readiness Tracker');
  docs.addRow(['ID', 'KSIA Domain', 'Question Ref.', 'Required document / evidence', 'Document type', 'Classification', 'IT-related?', 'Related framework / assessment', 'Responsible owner', 'Status', 'Evidence / file link', 'Screenshots required', 'Management approval', 'Gap / action required', 'Target date', 'Notes / source']);
  styleHeader(docs, [6, 34, 12, 60, 22, 26, 12, 30, 20, 16, 40, 12, 14, 36, 14, 30]);
  let n = 1;
  for (const i of items.filter((x) => x.kind === 'DOCUMENT')) {
    docs.addRow([n++, i.domainNumber ? `${i.domainNumber} – ${i.domainName}` : '', i.ref, i.title, i.docType, i.classification, IT_LABEL[i.itScope], i.relatedFrameworks, i.ownerText, STATUS_LABEL[i.status], filesFor(i.id), i.screenshotsRequired ? 'Yes' : 'No', i.mgmtApprovalRequired ? (i.mgmtApprovedAt ? 'Yes – approved' : 'Yes') : '', i.gapAction, i.dueDate ? fmtDate(i.dueDate) : '', i.notes]);
  }

  const certs = wb.addWorksheet('External Certificates');
  certs.addRow(['#', 'Certificate / approval / report', 'Issuer / provider identified in source', 'Purpose / related domains', 'Classification', 'Status', 'Evidence / certificate link', 'Expiry / renewal date', 'Notes']);
  styleHeader(certs, [6, 60, 36, 36, 26, 16, 40, 18, 40]);
  n = 1;
  for (const i of items.filter((x) => x.kind === 'CERTIFICATE')) {
    certs.addRow([n++, i.title, i.issuer, i.relatedFrameworks, i.classification, STATUS_LABEL[i.status], filesFor(i.id), i.expiryDate ? fmtDate(i.expiryDate) : '', i.gapAction ?? i.notes]);
  }

  const shots = wb.addWorksheet('Screenshots & Evidence');
  shots.addRow(['#', 'Domain / question', 'System / technology', 'Required screenshot or technical evidence', 'Company name / domain visible?', 'Evidence date visible?', 'Status', 'Evidence link / location', 'Notes']);
  styleHeader(shots, [6, 18, 30, 60, 16, 16, 16, 40, 40]);
  n = 1;
  const yn = (v: boolean | null) => (v === null ? '' : v ? 'Yes' : 'No');
  for (const i of items.filter((x) => x.kind === 'TECH_EVIDENCE')) {
    shots.addRow([n++, i.ref, i.system, i.title, yn(i.companyNameVisible), yn(i.evidenceDateVisible), STATUS_LABEL[i.status], filesFor(i.id), i.gapAction ?? i.notes]);
  }
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  const safe = `${eng.c.shortCode}-${eng.e.name}`.replace(/[^\p{L}\p{N}-]+/gu, '_');
  return { buffer, fileName: `${safe}-readiness-${new Date().toISOString().slice(0, 10)}.xlsx` };
}
