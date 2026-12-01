import { randomBytes } from 'node:crypto';

/** 24-char URL-safe random id. */
export function createId(): string {
  return randomBytes(18).toString('base64url');
}
