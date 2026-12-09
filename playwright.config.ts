import { defineConfig, devices } from '@playwright/test';

/** Not a dev port (3000-3007) nor another app's e2e port, so a running server is never reused by mistake. */
const PORT = Number(process.env.E2E_PORT ?? 3108);
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // The test machines are small (2 CPUs in CI): parallel workers cause timeouts that a single one does not have
  workers: 1,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    // A trace costs 9-15% of the test time. CI retries a failed test once, and the retry records the trace.
    trace: process.env.CI ? 'on-first-retry' : 'retain-on-failure',
  },
  // `page` is the guest's phone. The host screen is its own 1440x810 context in every project.
  // - android (Pixel 7): the game tests. The guest plays only on a phone.
  // - desktop: only the host-only tests (@desktop-only), the same Chromium engine as android.
  // - ios (iPhone 15, WebKit): only the smoke tests tagged @ios. The full game on a real iPhone is an owner check.
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, grepInvert: /@phone-only/ },
    { name: 'ios', use: { ...devices['iPhone 15'] }, timeout: 60_000, grep: /@ios/ },
    { name: 'android', use: { ...devices['Pixel 7'] }, grepInvert: /@desktop-only/ },
  ],
  webServer: {
    // E2E_NO_BUILD=1: use the build/ of an earlier run (only the e2e specs changed since)
    command: `${process.env.E2E_NO_BUILD ? '' : 'pnpm build && '}tsx e2e/server.ts`,
    url: `${BASE_URL}/healthz`,
    env: { E2E_PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
