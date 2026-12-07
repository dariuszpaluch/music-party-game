import fs from 'fs';
import path from 'path';

/** URLs the page loads: the browser code, its stylesheets and, in dev, the Vite client (hot reload). */
export type PageAssets = { js: string; css: string[]; client?: string };

/** Vite manifest entry of one input (only the fields the page needs). */
type ManifestEntry = { file: string; css?: string[] };
type Manifest = Record<string, ManifestEntry | undefined>;

/** Base URL of the browser files (`base` in vite.config.mts). */
const BASE = '/public/';
/** Inputs of the Vite build, relative to `src/frontend` (the Vite root). */
const ENTRIES = { js: 'app/app.ts', css: 'app/app.css' } as const;

/**
 * Reads the hashed file names from the Vite manifest. On every page request, like the other build outputs.
 * @param publicDir - The built `public/` folder.
 * @returns the URLs of the JS and CSS bundles.
 */
export const readBuiltAssets = (publicDir: string): PageAssets => {
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, '.vite', 'manifest.json'), 'utf8')) as Manifest;
  /**
   * Finds the built file of a manifest entry.
   * @param key - The manifest key (the source path of the entry).
   * @returns the public URL of the file.
   */
  const urlOf = (key: string): string => {
    const file = manifest[key]?.file;
    if (!file) throw new Error(`No ${key} in the Vite manifest`);
    return BASE + file;
  };
  const css = [urlOf(ENTRIES.css), ...(manifest[ENTRIES.js]?.css ?? []).map((file) => BASE + file)];
  return { js: urlOf(ENTRIES.js), css };
};

/** Source URLs served by the Vite dev server (`pnpm dev`). */
export const DEV_ASSETS: PageAssets = {
  js: BASE + ENTRIES.js,
  css: [BASE + ENTRIES.css],
  client: `${BASE}@vite/client`,
};
