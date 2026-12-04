// Text extraction from evidence files for the AI reviewer. Output stays in memory only.
import ExcelJS from 'exceljs';

export type Extracted = { fileName: string; text: string | null; note?: string };
const MAX_PER_FILE = 40_000;

export async function extractText(fileName: string, mime: string, bytes: Buffer): Promise<Extracted> {
  const lower = fileName.toLowerCase();
  try {
    if (mime === 'application/pdf' || lower.endsWith('.pdf')) {
      const { extractText: pdf, getDocumentProxy } = await import('unpdf');
      const doc = await getDocumentProxy(new Uint8Array(bytes));
      const { text } = await pdf(doc, { mergePages: true });
      const t = String(text).trim();
      return t ? { fileName, text: t.slice(0, MAX_PER_FILE) } : { fileName, text: null, note: 'PDF has no text layer (scanned). Needs human review or OCR.' };
    }
    if (lower.endsWith('.docx')) {
      const mammoth = await import('mammoth');
      const { value } = await mammoth.extractRawText({ buffer: bytes });
      return { fileName, text: value.trim().slice(0, MAX_PER_FILE) };
    }
    if (lower.endsWith('.xlsx')) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(bytes as unknown as ArrayBuffer); // exceljs types expect ArrayBuffer; Buffer works at runtime
      const out: string[] = [];
      wb.eachSheet((ws) => {
        out.push(`# Sheet: ${ws.name}`);
        ws.eachRow((row) => out.push((row.values as unknown[]).slice(1).map((v) => (v && typeof v === 'object' && 'text' in v ? String((v as { text: unknown }).text) : v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? ''))).join(' | ')));
      });
      return { fileName, text: out.join('\n').slice(0, MAX_PER_FILE) };
    }
    if (mime.startsWith('text/') || lower.endsWith('.csv') || lower.endsWith('.txt')) return { fileName, text: bytes.toString('utf8').slice(0, MAX_PER_FILE) };
    if (mime.startsWith('image/')) return { fileName, text: null, note: 'Image file: the text model cannot read it. Check the screenshot by eye.' };
    return { fileName, text: null, note: `Unsupported file type (${mime}).` };
  } catch {
    return { fileName, text: null, note: 'Could not read this file.' };
  }
}
