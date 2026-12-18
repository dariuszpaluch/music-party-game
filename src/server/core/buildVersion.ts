import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';

const VERSION_LENGTH = 12;

const compareNamesByCodePoint = (a: fs.Dirent, b: fs.Dirent): number => (a.name < b.name ? -1 : 1);

/** Hash of every file name and content under `dir` (the `public/` folder). Returns 'dev' when the folder is missing. */
export const buildVersion = (dir: string): string => {
  if (!fs.existsSync(dir)) {
    return 'dev';
  }

  const hash = createHash('sha256');

  const walk = (folder: string): void => {
    const entries = fs.readdirSync(folder, { withFileTypes: true }).sort(compareNamesByCodePoint);

    for (const entry of entries) {
      const file = path.join(folder, entry.name);

      if (entry.isDirectory()) {
        walk(file);
        continue;
      }

      hash.update(`${path.relative(dir, file)}\0`);
      hash.update(createHash('sha256').update(fs.readFileSync(file)).digest());
    }
  };

  walk(dir);

  return hash.digest('hex').slice(0, VERSION_LENGTH);
};
