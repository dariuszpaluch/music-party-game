import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { readInput } from './read-input.mjs';

const CODE_FILE = /\.(ts|tsx|js|cjs|mjs)$/;
const IGNORED_BY_CONFIG_BUT_NAMED_ON_COMMAND_LINE =
  /^(node_modules|build|coverage)\/|(^|\/)node_modules\/|^vendor\/sentry-browser\.min\.js$/;
const root = path.resolve(import.meta.dirname, '../..');
const bin = (name) => path.join(root, 'node_modules/.bin', name);

const input = await readInput();
const filePath = input.tool_input?.file_path;
const relative = filePath ? path.relative(root, path.resolve(root, filePath)) : '';

if (
  !CODE_FILE.test(relative) ||
  relative.startsWith('..') ||
  path.isAbsolute(relative) ||
  IGNORED_BY_CONFIG_BUT_NAMED_ON_COMMAND_LINE.test(relative)
) {
  process.exit(0);
}

const run = (name, args) => spawnSync(bin(name), args, { cwd: root, encoding: 'utf8' });

run('oxfmt', [relative]);
const lint = run('oxlint', [relative]);

if (lint.error) {
  console.error(`Could not run oxlint (${lint.error.message}). Run pnpm install.`);
  process.exit(2);
}

if (lint.status !== 0) {
  console.error(lint.stdout + lint.stderr);
  process.exit(2);
}
