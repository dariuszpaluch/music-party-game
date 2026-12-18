import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { findOldWords, type OldWordUse, type SourceFile } from './findOldWords';
import { EXCEPTIONS, NOT_RENAMED_YET, OLD_WORDS } from './oldWords';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const paths = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);

const textFiles: SourceFile[] = paths
  .filter((path) => existsSync(join(root, path)))
  .map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }))
  .filter(({ text }) => !text.includes('\0'));

const describe = ({ path, line, word, ticket, text }: OldWordUse): string =>
  `${line === 0 ? `${path}: file name` : `${path}:${line}:`} old word "${word}"${ticket ? ` (${ticket})` : ''}: ${text}`;

const uses = findOldWords(textFiles, { oldWords: OLD_WORDS, exceptions: EXCEPTIONS, notRenamedYet: NOT_RENAMED_YET });

if (uses.length > 0) {
  console.error(uses.map(describe).join('\n'));
  console.error(`\n${uses.length} old words. Use the new words of docs/code-names.md.`);
  process.exit(1);
}
