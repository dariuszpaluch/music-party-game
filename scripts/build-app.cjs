#!/usr/bin/env node
// Builds the server in the current folder: compiles TypeScript (`tsc -b`) into build/ and copies the files tsc
// does not emit (icons, views...). `pnpm build` then runs the Vite build of the browser code.
// Usage, from the repo root: node scripts/build-app.cjs [more src folders to copy]
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

/** Folders of `src/` that are copied to `build/`. */
const ASSET_DIRS = ['public', 'views'];

/**
 * Tells which files to copy: no TypeScript (tsc compiles it) and no dotfiles.
 * @param {string} file - Path of the file or folder.
 * @returns {boolean} true to copy it.
 */
const isAsset = (file) => !file.endsWith('.ts') && !path.basename(file).startsWith('.');

/**
 * Copies `src/<dir>` to `build/<dir>` for each folder that exists.
 * @param {string} appDir - App folder.
 * @param {string[]} dirs - Folder names under `src/`.
 */
const copyAssets = (appDir, dirs) => {
  for (const dir of dirs) {
    const from = path.join(appDir, 'src', dir);

    if (fs.existsSync(from)) {
      fs.cpSync(from, path.join(appDir, 'build', dir), { recursive: true, filter: isAsset });
    }
  }
};

/**
 * Cleans `build/`, compiles and copies the assets.
 * @param {string} appDir - App folder.
 * @param {string[]} extraDirs - Folders of `src/` to copy besides `public` and `views`.
 */
const buildApp = (appDir, extraDirs) => {
  fs.rmSync(path.join(appDir, 'build'), { recursive: true, force: true });
  // TypeScript 7 is installed as @typescript/native and does not export bin/tsc
  const tsc = path.join(path.dirname(require.resolve('@typescript/native/package.json')), 'bin', 'tsc');
  execFileSync(process.execPath, [tsc, '-b'], { cwd: appDir, stdio: 'inherit' });
  copyAssets(appDir, [...ASSET_DIRS, ...extraDirs]);
};

try {
  buildApp(process.cwd(), process.argv.slice(2));
} catch (error) {
  // tsc already printed its errors
  process.exit(typeof error?.status === 'number' ? error.status : 1);
}
