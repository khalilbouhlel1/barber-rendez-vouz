import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: 'mobile-360',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 360, height: 800 },
        storageState: '.data/playwright-auth.json',
      },
      dependencies: ['setup'],
    },
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        storageState: '.data/playwright-auth.json',
      },
      dependencies: ['setup'],
    },
  ],
  webServer: {
    command: `npm run e2e:prepare && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: 'ignore',
    stderr: 'pipe',
    env: {
      NODE_ENV: 'production',
      DATABASE_PATH: '.data/e2e.db',
      PUBLIC_BASE_URL: `http://localhost:${PORT}`,
      SHOP_TIMEZONE: 'Africa/Tunis',
      SHOP_COUNTRY_CALLING_CODE: '+216',
      SHOP_PHONE: '+21612345678',
      SHOP_NAME: 'Salon E2E',
      SHOP_SLUG: 'barber',
      INITIAL_ADMIN_EMAIL: 'barber@e2e.test',
      INITIAL_ADMIN_PASSWORD: 'e2e-pass',
      SUPER_ADMIN_EMAIL: 'root@e2e.test',
      SUPER_ADMIN_PASSWORD: 'root-pass-123',
      SESSION_SECRET: 'e2e-session-secret-at-least-32-characters-long',
      LOG_LEVEL: 'error',
    },
  },
});
