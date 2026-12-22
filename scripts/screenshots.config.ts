import { defineConfig, devices } from '@playwright/test';
import path from 'path';

import e2e from '../playwright.config';

const [webServer] = [e2e.webServer].flat();
const REPO_ROOT = path.resolve(__dirname, '..');

/** `pnpm docs:screenshots`: the e2e server and its Party fixture, but one run of `screenshots.ts`, not the e2e specs. */
export default defineConfig({
  ...e2e,
  testDir: '.',
  testMatch: 'screenshots.ts',
  retries: 0,
  reporter: 'list',
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'], deviceScaleFactor: 1 } }],
  webServer: webServer && { ...webServer, cwd: REPO_ROOT },
});
