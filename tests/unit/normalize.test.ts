import { describe, expect, it } from 'vitest';
import { normalize } from '@/lib/normalize';

describe('normalize', () => {
  it('lowercases and trims', () => expect(normalize('  ACME  MFA ')).toBe('acme mfa'));
  it('matches Arabic spelling variants', () => {
    expect(normalize('سياسة')).toBe(normalize('سياسه'));
    expect(normalize('أمن')).toBe(normalize('امن'));
  });
  it('strips diacritics and tatweel', () => expect(normalize('سِيَاسَـة')).toBe(normalize('سياسه')));
});
