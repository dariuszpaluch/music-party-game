import express from 'express';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import os from 'os';
import path from 'path';

import { createAppServer, errorTrackingScripts, sendCoreScript, SENTRY_BROWSER_PATH, SENTRY_INIT_PATH } from './server';

describe('sendCoreScript', () => {
  let server: Server | undefined;
  let tmp: string | undefined;

  afterEach(() => {
    server?.close();

    if (tmp) {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  // `sendFile` refuses a path with a dot folder unless `dotfiles: 'allow'` is set
  it('serves a file from a path with a dot folder', async () => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'core-script-'));
    const dir = path.join(tmp, 'node_modules', '.pnpm', 'core');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'script.js');
    writeFileSync(file, 'console.log("ok");');

    const app = express();
    app.get('/script.js', (_req, res) => sendCoreScript(res, file));
    const url = await new Promise<string>((resolve) => {
      const listening = app.listen(0, () => {
        const address = listening.address();
        resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
      });
      server = listening;
    });

    const res = await fetch(`${url}/script.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('javascript');
    expect(await res.text()).toBe('console.log("ok");');
  });
});

describe('errorTrackingScripts', () => {
  const DSN = 'http://abc@glitchtip:3000/7';

  it('is empty without a DSN', () => {
    expect(errorTrackingScripts('r1', undefined)).toBe('');
  });

  it('loads the SDK and passes the settings, escaped for the attribute', () => {
    const html = errorTrackingScripts('r1', DSN);
    expect(html).toContain(`<script src="${SENTRY_BROWSER_PATH}"></script>`);
    expect(html).toContain(`<script src="${SENTRY_INIT_PATH}" data-sentry="{&#34;dsn&#34;:&#34;${DSN}&#34;`);
    expect(html).toContain('&#34;release&#34;:&#34;r1&#34;');
    expect(html).not.toMatch(/data-sentry="[^"]*"[^>]*"/);
  });
});

describe('createAppServer errorTrackingScripts', () => {
  const base = { name: 'test', rootDir: os.tmpdir(), manifest: {} };

  it('gives views an empty value without a DSN', () => {
    expect(createAppServer({ ...base, sentryDsn: '' }).locals.errorTrackingScripts).toBe('');
  });

  it('gives views the script tags with the release', () => {
    const scripts = createAppServer({ ...base, sentryDsn: 'http://abc@glitchtip:3000/7', release: 'r9' }).locals
      .errorTrackingScripts;
    expect(scripts).toContain(SENTRY_INIT_PATH);
    expect(scripts).toContain('&#34;release&#34;:&#34;r9&#34;');
  });
});

describe('createAppServer static files', () => {
  let server: Server | undefined;
  let tmp: string | undefined;

  afterEach(() => {
    server?.close();

    if (tmp) {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('caches hashed files in public/assets for a year, other public files not', async () => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'core-static-'));
    mkdirSync(path.join(tmp, 'public', 'assets'), { recursive: true });
    writeFileSync(path.join(tmp, 'public', 'assets', 'app-ABCD1234.js'), '');
    writeFileSync(path.join(tmp, 'public', 'plain.js'), '');
    const app = createAppServer({ name: 'test', rootDir: tmp, manifest: {}, sentryDsn: '' });
    const url = await new Promise<string>((resolve) => {
      const listening = app.listen(0, () => {
        const address = listening.address();
        resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
      });
      server = listening;
    });

    const hashed = await fetch(`${url}/public/assets/app-ABCD1234.js`);
    expect(hashed.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    const plain = await fetch(`${url}/public/plain.js`);
    expect(plain.headers.get('cache-control')).toBe('public, max-age=0');
  });

  it('sends text files gzipped when the browser accepts it', async () => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'core-gzip-'));
    mkdirSync(path.join(tmp, 'public'), { recursive: true });
    writeFileSync(path.join(tmp, 'public', 'big.js'), 'console.log(1);\n'.repeat(500));
    const app = createAppServer({ name: 'test', rootDir: tmp, manifest: {}, sentryDsn: '' });
    const url = await new Promise<string>((resolve) => {
      const listening = app.listen(0, () => {
        const address = listening.address();
        resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
      });
      server = listening;
    });

    const res = await fetch(`${url}/public/big.js`, { headers: { 'Accept-Encoding': 'gzip' } });
    expect(res.headers.get('content-encoding')).toBe('gzip');
  });
});
