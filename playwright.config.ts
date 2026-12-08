import { defineConfig, devices } from '@playwright/test';

/** Not a dev port (3000-3007) nor another app's e2e port, so a running server is never reused by mistake. */
const PORT = Number(process.env.E2E_PORT ?? 3108);
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI runners have 2 CPUs; the default (half of the visible CPUs) is too many on the self-hosted VM
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    trace: 'retain-on-failure',
  },
  // `page` is the guest's phone: a computer, an iPhone (Safari engine) and an Android phone. The host screen is
  // its own 1440x810 context in every project.
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // WebKit on the 2-CPU runner cannot run 4-context game flows in time, so ios runs only the phone-screen checks
    // (join, turn, steal layout, 320 px). The real iPhone check of the full game is an owner check.
    { name: 'ios', use: { ...devices['iPhone 15'] }, timeout: 60_000, grepInvert: /@flow|@solo/ },
    // The two checks with 3-4 contexts run one after another, alone in WebKit: next to other tests they time out
    { name: 'ios-turn', use: { ...devices['iPhone 15'] }, timeout: 60_000, grep: /@solo-turn/, dependencies: ['ios'] },
    {
      name: 'ios-steal',
      use: { ...devices['iPhone 15'] },
      timeout: 60_000,
      grep: /@solo-steal/,
      dependencies: ['ios-turn'],
    },
    { name: 'android', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'pnpm build && tsx e2e/server.ts',
    url: `${BASE_URL}/healthz`,
    env: { E2E_PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
