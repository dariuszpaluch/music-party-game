// PreToolUse (Edit|Write): the agent may not change the files that define the checks.
import path from 'node:path';

import { readInput } from './read-input.mjs';

const PROTECTED = new Set(['.oxlintrc.json', '.oxfmtrc.jsonc']);
const root = path.resolve(import.meta.dirname, '../..');

const input = await readInput();
const filePath = input.tool_input?.file_path;

if (filePath && PROTECTED.has(path.relative(root, path.resolve(root, filePath)))) {
  console.error('This file defines the checks. Ask the user to change it.');
  process.exit(2);
}
