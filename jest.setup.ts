import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!process.env.DATA_DIR) {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'kv-test-'));
}

// Tests must never report to a real GlitchTip, whatever the shell has set
delete process.env.SENTRY_DSN;
