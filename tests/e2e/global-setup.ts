import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';

export default function globalSetup() {
  const DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgresql://rh:rh@localhost:5432/rh_e2e';
  rmSync('.dev-outbox', { recursive: true, force: true });
  rmSync('.e2e-storage', { recursive: true, force: true });
  execSync('pnpm exec tsx scripts/e2e-prepare.ts', { stdio: 'inherit', env: { ...process.env, DATABASE_URL } });
}
