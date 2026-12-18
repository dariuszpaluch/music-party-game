// Stop: runs `pnpm check` when the turn changed code or config. Docs-only turns end at once.
import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { readInput } from './read-input.mjs';

const CODE_PATH =
  /^(src|e2e|scripts)\/|^(package\.json|tsconfig[^/]*\.json|\.oxlintrc\.json|\.oxfmtrc\.jsonc|playwright\.config\.ts|vite\.config\.mts)$/;
const MAX_OUTPUT = 20000;
const root = path.resolve(import.meta.dirname, '../..');

/**
 * Paths in `git status --porcelain -z`. A rename or copy entry (`R  new`) is followed by the old path.
 */
const changedPaths = (porcelain) => {
  const entries = porcelain.split('\0').filter(Boolean);
  const paths = [];

  for (let i = 0; i < entries.length; i += 1) {
    paths.push(entries[i].slice(3));

    if (/^[RC]/.test(entries[i])) {
      i += 1;
      paths.push(entries[i]);
    }
  }

  return paths;
};

const input = await readInput();

// The agent already continues because of this hook. Blocking again could loop for ever.
if (input.stop_hook_active) {
  process.exit(0);
}

const status = spawnSync('git', ['status', '--porcelain', '-z', '--untracked-files=all'], {
  cwd: root,
  encoding: 'utf8',
});

if (!changedPaths(status.stdout).some((file) => CODE_PATH.test(file))) {
  process.exit(0);
}

const check = spawnSync('pnpm', ['check'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

if (check.error) {
  console.error(`Could not run pnpm check (${check.error.message}).`);
  process.exit(2);
}

if (check.status !== 0) {
  console.error((check.stdout + check.stderr).slice(-MAX_OUTPUT));
  process.exit(2);
}
