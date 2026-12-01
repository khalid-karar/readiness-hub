import { describe, expect, it } from 'vitest';
import { getEnv } from '@/lib/env';

describe('getEnv', () => {
  it('rejects missing variables', () => expect(() => getEnv({} as NodeJS.ProcessEnv)).toThrow());
});
