export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  zip: 'application/zip',
};

export type FileCheck = { ok: true; mime: string; ext: string } | { ok: false; error: string };

const startsWith = (b: Buffer, bytes: number[]) => bytes.every((v, i) => b[i] === v);

/** Validates by extension AND magic bytes. Executables disguised as documents are rejected. */
export function validateUpload(fileName: string, data: Buffer): FileCheck {
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  const mime = MIME[ext];
  if (!mime) return { ok: false, error: `File type .${ext} is not allowed.` };
  if (data.length === 0) return { ok: false, error: 'The file is empty.' };
  if (data.length > MAX_UPLOAD_BYTES) return { ok: false, error: 'The file is larger than 50 MB.' };

  const isZip = startsWith(data, [0x50, 0x4b, 0x03, 0x04]);
  const bad = (what: string): FileCheck => ({ ok: false, error: `The file content does not look like a real ${what}.` });
  switch (ext) {
    case 'pdf':
      return startsWith(data, [0x25, 0x50, 0x44, 0x46, 0x2d]) ? { ok: true, mime, ext } : bad('PDF');
    case 'png':
      return startsWith(data, [0x89, 0x50, 0x4e, 0x47]) ? { ok: true, mime, ext } : bad('PNG image');
    case 'jpg':
    case 'jpeg':
      return startsWith(data, [0xff, 0xd8, 0xff]) ? { ok: true, mime, ext } : bad('JPEG image');
    case 'zip':
      return isZip ? { ok: true, mime, ext } : bad('ZIP archive');
    case 'docx':
    case 'xlsx':
    case 'pptx':
      return isZip && data.includes('[Content_Types].xml') ? { ok: true, mime, ext } : bad(`.${ext} document`);
    default: {
      // csv / txt: must be text, never a binary or executable.
      const head = data.subarray(0, 8192);
      if (head.includes(0) || startsWith(data, [0x4d, 0x5a]) || startsWith(data, [0x7f, 0x45, 0x4c, 0x46]) || isZip) return bad('text file');
      return { ok: true, mime, ext };
    }
  }
}

export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const cleaned = base.replace(/[^\p{L}\p{N}._ -]/gu, '_').replace(/\s+/g, ' ').trim().slice(0, 120);
  return cleaned.replace(/^\.+/, '') || 'file';
}
