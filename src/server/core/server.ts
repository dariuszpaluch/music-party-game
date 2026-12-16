import compression from "compression";
import { escapeXML, renderFile } from "ejs";
import express, { Express, RequestHandler, Response } from "express";
import path from "path";

import { buildVersion } from "./buildVersion";
import { browserErrorTracking, getSentryDsn } from "./errorTracking";
import { createErrorTunnel } from "./errorTunnel";
import { createHealthHandler } from "./health";
import { securityHeaders, type CspSources } from "./securityHeaders";

/** Path of the vendored Sentry browser bundle. Pages load it only when error tracking is on. */
export const SENTRY_BROWSER_PATH = "/vendor/sentry.js";
// `src/server/core` and `build/server/core` are both three levels below the repo root, where `vendor/` sits,
// so the path is the same in dev, tests and the Docker image
const VENDOR_DIR = path.join(__dirname, "..", "..", "..", "vendor");
const SENTRY_BROWSER_FILE = path.join(VENDOR_DIR, "sentry-browser.min.js");
/** Path of the script that starts the browser SDK. It reads its settings from `data-sentry` of its own tag. */
export const SENTRY_INIT_PATH = "/vendor/sentry-init.js";
const SENTRY_INIT_FILE = path.join(VENDOR_DIR, "sentry-init.js");

/**
 * Sends a script file that ships with core.
 * `dotfiles: 'allow'`: a script path can hold a dot folder, and `sendFile` answers 404
 * for such a path by default.
 * @param res - Express response.
 * @param file - Absolute path of the script, fixed in code (never from the request).
 */
export const sendCoreScript = (res: Response, file: string): void => {
  res.setHeader("Content-Type", "application/javascript");
  res.sendFile(file, { dotfiles: "allow" });
};

/**
 * Script tags that load and start the browser SDK. Pages print them with `<%- errorTrackingScripts %>`
 * (createAppServer puts the value in `app.locals`).
 * @param release - Same build id as the server release.
 * @param dsn - A valid DSN, or undefined when error tracking is off.
 * @returns the HTML, or an empty string when error tracking is off.
 */
export const errorTrackingScripts = (
  release: string,
  dsn: string | undefined,
): string => {
  const settings = browserErrorTracking(release, { SENTRY_DSN: dsn });
  if (!settings) return "";
  return (
    `<script src="${SENTRY_BROWSER_PATH}"></script>\n` +
    `<script src="${SENTRY_INIT_PATH}" data-sentry="${escapeXML(JSON.stringify(settings))}"></script>`
  );
};

export type PwaManifest = Record<string, unknown>;

export type AppServerOptions = {
  /** App name used in logs and in the `/healthz` response. */
  name: string;
  /** Folder with the compiled app (`build/`), containing `views/` and `public/`. */
  rootDir: string;
  /** Web app manifest served at `/manifest.json`. */
  manifest: PwaManifest;
  /** Favicon path relative to `public/`. */
  favicon?: string;
  /** Max JSON request body size (express.json `limit`), default `100kb`. */
  jsonLimit?: string;
  /** DSN for error tracking, default `SENTRY_DSN`. Without it the tunnel and the browser SDK file are not served. */
  sentryDsn?: string;
  /** Error tracking release of the browser SDK, default `buildVersion(rootDir/public)`. Pass the server release. */
  release?: string;
  /** Fetch used by the error tunnel; tests pass a mock. */
  fetchImpl?: typeof fetch;
  /** Folder with the nightly kv backups, default `BACKUP_DIR`. `/healthz` reports the age of the newest one. */
  backupDir?: string;
  /** Extra Content-Security-Policy sources of the app (other sites it loads), added to the core policy. */
  csp?: CspSources;
  /** Checks that run before everything else, the static files and `/healthz` too (the request guards of the app). */
  guards?: RequestHandler[];
};

/**
 * Creates an Express app with the shared PWA setup: security headers (CSP and others), gzip, EJS views, JSON body
 * parsing, static assets at `/public`, service worker at `/sw.js`, `/manifest.json`, favicon and `/healthz`. With
 * a Sentry DSN it also serves the browser SDK at `/vendor/sentry.js` and the event tunnel `POST /api/errors`. Every
 * view gets `errorTrackingScripts` (empty without a DSN) to print before the page's own scripts. Everything lives at
 * the root - mount the app's routes on the result.
 */
export const createAppServer = ({
  name,
  rootDir,
  manifest,
  favicon = "icons/icon-32.png",
  jsonLimit,
  sentryDsn: rawSentryDsn = process.env.SENTRY_DSN,
  release,
  fetchImpl,
  backupDir = process.env.BACKUP_DIR || undefined,
  csp,
  guards = [],
}: AppServerOptions): Express => {
  // A bad DSN is logged and means "off"; it must not crash the app at boot
  const sentryDsn = getSentryDsn({ SENTRY_DSN: rawSentryDsn });
  const app = express();
  const publicDir = path.join(rootDir, "public");
  app.disable("x-powered-by");
  guards.forEach((guard) => app.use(guard));
  app.use(securityHeaders(csp));
  // gzip for pages, scripts and JSON: Express does not compress, and not every entrance has a proxy that does
  app.use(compression());

  // Registered explicitly so Express uses core's ejs, not whatever version happens to be hoisted
  app.engine("ejs", renderFile);
  app.set("view engine", "ejs");
  app.set("views", path.join(rootDir, "views"));
  app.locals.errorTrackingScripts = sentryDsn
    ? errorTrackingScripts(release ?? buildVersion(publicDir), sentryDsn)
    : "";
  // Before express.json: the tunnel reads its own raw body
  if (sentryDsn) {
    app.use(createErrorTunnel(sentryDsn, { fetchImpl }));
    app.get(SENTRY_BROWSER_PATH, (_req, res) =>
      sendCoreScript(res, SENTRY_BROWSER_FILE),
    );
    app.get(SENTRY_INIT_PATH, (_req, res) =>
      sendCoreScript(res, SENTRY_INIT_FILE),
    );
  }
  app.use(express.json({ limit: jsonLimit }));
  // Bundlers write files with a content hash in the name to public/assets: a new build gives new URLs
  app.use(
    "/public/assets",
    express.static(path.join(publicDir, "assets"), {
      immutable: true,
      maxAge: "1y",
    }),
  );
  app.use("/public", express.static(publicDir));

  app.get("/sw.js", (_req, res) => {
    // The worker would get the page CSP for its own fetches and could not cache other sites
    res.removeHeader("Content-Security-Policy");
    res.setHeader("Content-Type", "application/javascript");
    res.sendFile(path.join(publicDir, "sw.js"));
  });

  app.get("/manifest.json", (_req, res) => {
    res.json(manifest);
  });

  app.get("/favicon.ico", (_req, res) => {
    res.sendFile(path.join(publicDir, favicon));
  });

  // Liveness probe for Docker HEALTHCHECK and the CI smoke test
  app.get("/healthz", createHealthHandler({ name, backupDir }));

  return app;
};

/**
 * Starts listening and logs the UI URL.
 */
export const listen = (app: Express, port: number, name: string): void => {
  app.listen(port, () => {
    console.info(`[Server] ${name} UI: http://localhost:${port}/`);
  });
};
