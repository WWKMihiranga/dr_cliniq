import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

process.loadEnvFile('.env');
const env = {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
  OWNER_DATABASE_URL: process.env.TEST_OWNER_DATABASE_URL ?? '',
  SECRET_KEY: process.env.SECRET_KEY ?? '',
  APP_URL: 'http://localhost:3100',
  BACKUP_KEY: process.env.BACKUP_KEY ?? '',
  BACKUP_DIR: join(tmpdir(), 'drcliniq-e2e-backups'),
  SMTP_URL: '',
  MAIL_FROM: '',
};
/** Needs `npm run build` first. Uses the separate _test database and its own port. */
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 2,
  reporter: 'list',
  use: { baseURL: env.APP_URL, channel: 'chrome', actionTimeout: 15_000, trace: 'retain-on-failure' },
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'tablet', use: { viewport: { width: 834, height: 1112 }, colorScheme: 'dark' } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: [
    { command: 'npx tsx scripts/migrate.ts && npx next start --port 3100', url: 'http://localhost:3100/api/health', env, reuseExistingServer: false },
    { command: 'npx tsx --conditions=react-server scripts/worker.ts', env, reuseExistingServer: false, wait: { stdout: /Worker ready/ } },
  ],
});
