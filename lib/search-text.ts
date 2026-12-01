import { normalize } from '@/lib/normalize';

/** Builds the normalized text stored in `search_text` columns. */
export function buildSearchText(...parts: (string | number | null | undefined | string[])[]): string {
  return normalize(
    parts
      .flatMap((p) => (Array.isArray(p) ? p : [p]))
      .filter((p) => p !== null && p !== undefined && p !== '')
      .join(' '),
  );
}

export function slugify(input: string): string {
  const s = input.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 40) || 'client';
}
