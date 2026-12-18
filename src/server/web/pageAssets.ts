import fs from 'fs';
import path from 'path';

export type PageAssets = { js: string; css: string[]; client?: string };

type ManifestEntry = { file: string; css?: string[] };
type Manifest = Record<string, ManifestEntry | undefined>;

const BASE = '/public/';
const ENTRIES = { js: 'app/app.ts', css: 'app/app.css' } as const;

/** Reads the Vite manifest from disk on every call. */
export const readBuiltAssets = (publicDir: string): PageAssets => {
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, '.vite', 'manifest.json'), 'utf8')) as Manifest;

  const urlOf = (key: string): string => {
    const file = manifest[key]?.file;

    if (!file) {
      throw new Error(`No ${key} in the Vite manifest`);
    }

    return BASE + file;
  };

  const css = [urlOf(ENTRIES.css), ...(manifest[ENTRIES.js]?.css ?? []).map((file) => BASE + file)];

  return { js: urlOf(ENTRIES.js), css };
};

export const DEV_ASSETS: PageAssets = {
  js: BASE + ENTRIES.js,
  css: [BASE + ENTRIES.css],
  client: `${BASE}@vite/client`,
};
