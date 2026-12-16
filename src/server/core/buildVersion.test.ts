import fs from 'fs';
import os from 'os';
import path from 'path';

import { buildVersion } from './buildVersion';

describe('buildVersion', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-version-'));
    fs.mkdirSync(path.join(dir, 'screens'));
    fs.writeFileSync(path.join(dir, 'app.js'), 'one');
    fs.writeFileSync(path.join(dir, 'screens', 'learn.js'), 'two');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('is the same for the same files and changes when a file changes', () => {
    const first = buildVersion(dir);
    expect(first).toMatch(/^[0-9a-f]{12}$/);
    expect(buildVersion(dir)).toBe(first);
    fs.writeFileSync(path.join(dir, 'screens', 'learn.js'), 'three');
    expect(buildVersion(dir)).not.toBe(first);
  });

  it('is "dev" without the folder', () => {
    expect(buildVersion(path.join(dir, 'missing'))).toBe('dev');
  });
});
