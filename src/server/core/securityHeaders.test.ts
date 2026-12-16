import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import os from 'os';
import path from 'path';

import { contentSecurityPolicy } from './securityHeaders';
import { createAppServer, type AppServerOptions } from './server';

describe('contentSecurityPolicy', () => {
  it('allows only the app itself by default, fonts included', () => {
    const policy = contentSecurityPolicy();
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("script-src 'self';");
    expect(policy).toContain("style-src 'self' 'unsafe-inline';");
    expect(policy).toContain("font-src 'self';");
    expect(policy).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
  });

  it("adds the app's sources and drops 'none' next to them", () => {
    const policy = contentSecurityPolicy({ 'img-src': ['https:'], 'frame-ancestors': ["'self'"] });
    expect(policy).toContain("img-src 'self' data: blob: https:");
    expect(policy).toContain("frame-ancestors 'self';");
    expect(policy).toContain("script-src 'self';");
  });
});

describe('createAppServer security headers', () => {
  let server: Server | undefined;
  let rootDir: string;

  beforeEach(() => {
    rootDir = mkdtempSync(path.join(os.tmpdir(), 'core-headers-'));
    mkdirSync(path.join(rootDir, 'public'));
    writeFileSync(path.join(rootDir, 'public', 'sw.js'), '// worker');
  });

  afterEach(() => {
    server?.close();
    rmSync(rootDir, { recursive: true, force: true });
  });

  /**
   * Starts an app server on a free port.
   * @param options - Extra createAppServer options.
   * @returns the base URL.
   */
  const start = async (options: Partial<AppServerOptions> = {}): Promise<string> => {
    const app = createAppServer({ name: 'test', rootDir, manifest: {}, sentryDsn: '', ...options });
    const port = await new Promise<number>((resolve) => {
      server = app.listen(0, () => {
        const address = server?.address();
        resolve(typeof address === 'object' && address ? address.port : 0);
      });
    });
    return `http://127.0.0.1:${port}`;
  };

  it('sets the headers on every answer, also on a 404, and hides Express', async () => {
    const base = await start();
    for (const urlPath of ['/healthz', '/nothing-here']) {
      const res = await fetch(`${base}${urlPath}`);
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin');
      expect(res.headers.get('x-powered-by')).toBeNull();
    }
    expect((await fetch(`${base}/healthz`)).headers.get('content-security-policy')).toBe(contentSecurityPolicy());
    // Express answers a 404 with its own stricter policy
    expect((await fetch(`${base}/nothing-here`)).headers.get('content-security-policy')).toBe("default-src 'none'");
  });

  it('uses the extra sources of the app and allows same-origin frames when the app asks', async () => {
    const res = await fetch(`${await start({ csp: { 'frame-ancestors': ["'self'"] } })}/healthz`);
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'self';");
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
  });

  it('sends the service worker without a CSP, so it can still cache other sites', async () => {
    const res = await fetch(`${await start()}/sw.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
