import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';

const VERSION_LENGTH = 12;

/**
 * Version of the client files: a hash of every file name and content under `dir`. The same build always
 * gives the same version, also after a restart; a deploy that changes a client file gives a new one.
 * Apps use it as the error tracking release, so the server and the page report the same id.
 * @param dir - The `public/` folder.
 * @returns a short hex id, or 'dev' when the folder is missing.
 */
export const buildVersion = (dir: string): string => {
  if (!fs.existsSync(dir)) {
    return 'dev';
  }

  const hash = createHash('sha256');

  const walk = (folder: string): void => {
    // Plain code-point order: the same on every machine, unlike a locale compare.
    const entries = fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));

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
