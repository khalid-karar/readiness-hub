import { describe, expect, it } from 'vitest';
import { safeFileName, validateUpload } from '@/lib/filetype';

const pdf = Buffer.from('%PDF-1.7\nhello');
const exe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]);

describe('validateUpload', () => {
  it('accepts a real PDF', () => expect(validateUpload('policy.pdf', pdf).ok).toBe(true));
  it('rejects an executable renamed to .pdf', () => expect(validateUpload('policy.pdf', exe).ok).toBe(false));
  it('rejects an executable renamed to .txt', () => expect(validateUpload('notes.txt', exe).ok).toBe(false));
  it('rejects disallowed extensions', () => expect(validateUpload('run.exe', exe).ok).toBe(false));
  it('rejects empty files', () => expect(validateUpload('a.pdf', Buffer.alloc(0)).ok).toBe(false));
  it('requires OOXML structure for docx', () => {
    const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('[Content_Types].xml')]);
    expect(validateUpload('a.docx', zip).ok).toBe(true);
    expect(validateUpload('a.docx', Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2])).ok).toBe(false);
  });
  it('accepts csv text with Arabic', () => expect(validateUpload('a.csv', Buffer.from('اسم,قيمة\n1,2')).ok).toBe(true));
});

describe('safeFileName', () => {
  it('strips paths and unsafe characters', () => {
    expect(safeFileName('../../etc/passwd')).toBe('passwd');
    expect(safeFileName('C:\\x\\a<b>.pdf')).toBe('a_b_.pdf');
  });
  it('keeps Arabic names', () => expect(safeFileName('سياسة الأمن.pdf')).toBe('سياسة الأمن.pdf'));
});
