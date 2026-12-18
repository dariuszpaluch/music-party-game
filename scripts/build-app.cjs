#!/usr/bin/env node
// Usage, from the repo root: node scripts/build-app.cjs [more src folders to copy]
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ASSET_DIRS = ['public', 'views'];

const isAsset = (file) => !file.endsWith('.ts') && !path.basename(file).startsWith('.');

const copyAssets = (appDir, dirs) => {
  for (const dir of dirs) {
    const from = path.join(appDir, 'src', dir);

    if (fs.existsSync(from)) {
      fs.cpSync(from, path.join(appDir, 'build', dir), { recursive: true, filter: isAsset });
    }
  }
};

const buildApp = (appDir, extraDirs) => {
  fs.rmSync(path.join(appDir, 'build'), { recursive: true, force: true });
  const tscOfNativeTypescript = path.join(
    path.dirname(require.resolve('@typescript/native/package.json')),
    'bin',
    'tsc',
  );
  execFileSync(process.execPath, [tscOfNativeTypescript, '-b'], { cwd: appDir, stdio: 'inherit' });
  copyAssets(appDir, [...ASSET_DIRS, ...extraDirs]);
};

try {
  buildApp(process.cwd(), process.argv.slice(2));
} catch (error) {
  process.exit(typeof error?.status === 'number' ? error.status : 1);
}
