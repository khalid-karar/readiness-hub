import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname) } },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    globalSetup: ['tests/helpers/global-setup.ts'],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://rh:rh@localhost:5432/rh_test',
      APP_URL: 'http://localhost:3000',
      SESSION_PEPPER: 'test-session-pepper-0123456789',
      OTP_PEPPER: 'test-otp-pepper-0123456789ab',
      EMAIL_DRIVER: 'dev',
      SMTP_FROM: 'Test <test@example.com>',
      STORAGE_DRIVER: 'local',
      LOCAL_STORAGE_DIR: '.test-storage',
      SETTINGS_KEY: 'test-settings-key-0123456789abcdefghij',
    },
  },
});
