import compression from 'compression';
import { escapeXML, renderFile } from 'ejs';
import express, { Express, RequestHandler, Response } from 'express';
import path from 'path';

import { buildVersion } from './buildVersion';
import { browserErrorTracking, getSentryDsn } from './errorTracking';
import { createErrorTunnel } from './errorTunnel';
import { createHealthHandler } from './health';
import { securityHeaders, type CspSources } from './securityHeaders';

export const SENTRY_BROWSER_PATH = '/vendor/sentry.js';
const VENDOR_DIR = path.join(__dirname, '..', '..', '..', 'vendor');
const SENTRY_BROWSER_FILE = path.join(VENDOR_DIR, 'sentry-browser.min.js');
export const SENTRY_INIT_PATH = '/vendor/sentry-init.js';
const SENTRY_INIT_FILE = path.join(VENDOR_DIR, 'sentry-init.js');

/** `file` is an absolute path fixed in code, never taken from the request. */
export const sendCoreScript = (res: Response, file: string): void => {
  res.setHeader('Content-Type', 'application/javascript');
  res.sendFile(file, { dotfiles: 'allow' });
};

/** Returns an empty string when error tracking is off (`dsn` undefined). */
export const errorTrackingScripts = (release: string, dsn: string | undefined): string => {
  const settings = browserErrorTracking(release, { SENTRY_DSN: dsn });

  if (!settings) {
    return '';
  }

  return (
    `<script src="${SENTRY_BROWSER_PATH}"></script>\n` +
    `<script src="${SENTRY_INIT_PATH}" data-sentry="${escapeXML(JSON.stringify(settings))}"></script>`
  );
};

export type PwaManifest = Record<string, unknown>;

export type AppServerOptions = {
  name: string;
  /** The compiled app (`build/`), with `views/` and `public/`. */
  rootDir: string;
  manifest: PwaManifest;
  /** Default: `SENTRY_DSN`. Without it the tunnel and the browser SDK file are not served. */
  sentryDsn?: string;
  /** Default: `buildVersion(rootDir/public)`. Pass the server release. */
  release?: string;
  fetchImpl?: typeof fetch;
  /** Default: `BACKUP_DIR`. `/healthz` reports the age of the newest backup in it. */
  backupDir?: string;
  csp?: CspSources;
  /** Run before everything else, the static files and `/healthz` too. */
  guards?: RequestHandler[];
};

/**
 * Mount the app's routes on the result. Every view gets `errorTrackingScripts` (empty without a DSN) to print before
 * the page's own scripts.
 */
export const createAppServer = ({
  name,
  rootDir,
  manifest,
  sentryDsn: rawSentryDsn = process.env.SENTRY_DSN,
  release,
  fetchImpl,
  backupDir = process.env.BACKUP_DIR || undefined,
  csp,
  guards = [],
}: AppServerOptions): Express => {
  const sentryDsn = getSentryDsn({ SENTRY_DSN: rawSentryDsn });
  const app = express();
  const publicDir = path.join(rootDir, 'public');
  app.disable('x-powered-by');
  guards.forEach((guard) => app.use(guard));
  app.use(securityHeaders(csp));
  app.use(compression());

  app.engine('ejs', renderFile);
  app.set('view engine', 'ejs');
  app.set('views', path.join(rootDir, 'views'));
  app.locals.errorTrackingScripts = sentryDsn
    ? errorTrackingScripts(release ?? buildVersion(publicDir), sentryDsn)
    : '';

  if (sentryDsn) {
    app.use(createErrorTunnel(sentryDsn, { fetchImpl }));
    app.get(SENTRY_BROWSER_PATH, (_req, res) => sendCoreScript(res, SENTRY_BROWSER_FILE));
    app.get(SENTRY_INIT_PATH, (_req, res) => sendCoreScript(res, SENTRY_INIT_FILE));
  }

  app.use(express.json());
  app.use('/public/assets', express.static(path.join(publicDir, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use('/public', express.static(publicDir));

  app.get('/manifest.json', (_req, res) => {
    res.json(manifest);
  });

  app.get('/favicon.ico', (_req, res) => {
    res.sendFile(path.join(publicDir, 'icons/icon-32.png'));
  });

  app.get('/healthz', createHealthHandler({ name, backupDir }));

  return app;
};

export const listen = (app: Express, port: number, name: string): void => {
  app.listen(port, () => {
    console.info(`[Server] ${name} UI: http://localhost:${port}/`);
  });
};
