import { defineConfig, devices } from '@playwright/test';

const DEFAULT_E2E_PORT = 3108;
const PORT = Number(process.env.E2E_PORT ?? DEFAULT_E2E_PORT);
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    trace: process.env.CI ? 'on-first-retry' : 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, grepInvert: /@phone-only/ },
    { name: 'ios', use: { ...devices['iPhone 15'] }, timeout: 60_000, grep: /@ios/ },
    { name: 'android', use: { ...devices['Pixel 7'] }, grepInvert: /@desktop-only/ },
  ],
  webServer: {
    command: `${process.env.E2E_NO_BUILD ? '' : 'pnpm build && '}tsx e2e/server.ts`,
    url: `${BASE_URL}/healthz`,
    env: { E2E_PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
