import { defineConfig } from '@playwright/test';

const PORT = 3100;
const DB = process.env.E2E_DATABASE_URL ?? 'postgresql://rh:rh@localhost:5432/rh_e2e';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 240_000,
  expect: { timeout: 45_000 },
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Use a system Chrome when Playwright's own browser is not installed (CHROME_PATH), e.g. in CI sandboxes.
    launchOptions: { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] },
    acceptDownloads: true,
  },
  webServer: {
    command: `pnpm exec next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: DB,
      APP_URL: `http://localhost:${PORT}`,
      SESSION_PEPPER: 'e2e-session-pepper-0123456789',
      OTP_PEPPER: 'e2e-otp-pepper-0123456789abcd',
      EMAIL_DRIVER: 'dev',
      SMTP_FROM: 'Readiness Hub <no-reply@example.com>',
      STORAGE_DRIVER: 'local',
      LOCAL_STORAGE_DIR: '.e2e-storage',
      SETTINGS_KEY: 'e2e-settings-key-0123456789abcdefghij',
    },
  },
});
