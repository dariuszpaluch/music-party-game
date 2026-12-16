import type * as Sentry from '@sentry/node';

/** Env variable with the GlitchTip (Sentry) DSN. Empty, missing or invalid turns error tracking off. */
export const SENTRY_DSN_ENV = 'SENTRY_DSN';
/** Path of the tunnel that forwards browser events to GlitchTip. */
export const ERROR_TUNNEL_PATH = '/api/errors';

export type ErrorTrackingOptions = {
  /** Name of the app, sent as the `app` tag. */
  appName: string;
  /** Build id. Use the same value in the browser so both sides group by one release. */
  release: string;
};

export type ErrorContext = Record<string, unknown>;

type SentryModule = typeof Sentry;
type Integration = Extract<NonNullable<Sentry.NodeOptions['integrations']>, unknown[]>[number];
type DataCollection = NonNullable<Sentry.NodeOptions['dataCollection']>;

/**
 * Sentry 11 has no `sendDefaultPii`: `dataCollection` replaces it, and its defaults collect user info, cookies,
 * headers and bodies. Everything is off here.
 */
export const PRIVATE_DATA_COLLECTION: DataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  stackFrameVariables: false,
  databaseQueryData: false,
};

const warnedDsns = new Set<string>();

let sentryModule: SentryModule | undefined;

/**
 * Loads the SDK on first use. It costs about 40 MiB of memory, so an app without a DSN must never load it.
 */
const loadSentry = (): SentryModule => {
  sentryModule ??= require('@sentry/node') as SentryModule;
  return sentryModule;
};

/**
 * The one place that reads and checks the DSN. The returned string is the canonical form: it is used for the
 * server init, the page and the tunnel check. A bad value must not crash the app at boot, so it is
 * logged (once) and treated as "off".
 * @param env - Environment to read (a test passes its own).
 * @returns the trimmed DSN, or undefined when error tracking is off.
 */
export const getSentryDsn = (env: NodeJS.ProcessEnv = process.env): string | undefined => {
  const dsn = env[SENTRY_DSN_ENV]?.trim();
  if (!dsn) return undefined;
  if (parseDsn(dsn)) return dsn;
  if (!warnedDsns.has(dsn)) {
    warnedDsns.add(dsn);
    console.warn(
      `[ErrorTracking] ${SENTRY_DSN_ENV} is not a valid DSN (http(s)://key@host[/prefix]/project-id, numeric, no password, query or hash). Error tracking is off.`,
    );
  }
  return undefined;
};

// The same shape that Sentry's own parser (`dsnFromString`) turns into a DSN without changing it: no password,
// no query, no hash, no trailing slash, a numeric project id. Then the string we render into the page is exactly
// the `dsn` the SDK writes into the envelope header, which the tunnel compares.
const DSN_PATTERN = /^(https?):\/\/(\w+)@(\[[:.%\w]+\]|[\w.-]+)(?::(\d+))?\/((?:[\w.-]+\/)*)(\d+)$/;

export type ParsedDsn = { protocol: string; host: string; port: string; pathPrefix: string; projectId: string };

/**
 * @param dsn - Candidate DSN.
 * @returns its parts, or undefined when Sentry would not keep it as it is.
 */
export const parseDsn = (dsn: string): ParsedDsn | undefined => {
  const match = DSN_PATTERN.exec(dsn);
  if (!match) return undefined;
  const [, protocol, , host, port = '', path = '', projectId] = match;
  return { protocol, host, port, pathPrefix: path ? `/${path.slice(0, -1)}` : '', projectId };
};

/** Query keys whose values are secrets: the seat token, the host key, the Spotify login `code` and `state`. */
const SECRET_QUERY_KEYS = ['token', 'key', 'code', 'state'];
const REDACTED = '[redacted]';
const SECRET_QUERY_VALUE = new RegExp(`([?&;](?:${SECRET_QUERY_KEYS.join('|')})=)[^&#;\\s]*`, 'gi');

/** Replaces the value of every secret query key in a URL or a query string (`a=1&token=x`). Other values stay. */
export const redactQuery = (text: string): string =>
  // The leading `&` lets a bare query string (`token=x`) match like a key in a URL
  `&${text}`.replace(SECRET_QUERY_VALUE, `$1${REDACTED}`).slice(1);

const redactValue = (value: unknown): unknown => (typeof value === 'string' ? redactQuery(value) : value);

/**
 * Removes private request data: headers with credentials, cookies and the body, and the secret values of the URL and
 * the query string.
 * @param event - Event that is about to be sent.
 * @returns the same event, cleaned.
 */
export const scrubEvent = <T extends Sentry.ErrorEvent>(event: T): T => {
  const crumbs = event.breadcrumbs?.map(scrubBreadcrumb);
  const base = crumbs ? { ...event, breadcrumbs: crumbs } : event;
  if (!base.request) return base;
  const { headers, cookies: _cookies, data: _data, ...request } = base.request;
  const cleaned = {
    ...request,
    ...(request.url ? { url: redactQuery(request.url) } : {}),
    ...(typeof request.query_string === 'string' ? { query_string: redactQuery(request.query_string) } : {}),
  };
  if (!headers) return { ...base, request: cleaned };
  const kept = Object.fromEntries(
    Object.entries(headers).filter(([name]) => !['authorization', 'cookie'].includes(name.toLowerCase())),
  );
  return { ...base, request: { ...cleaned, headers: kept } };
};

/** Redacts the URLs of a breadcrumb (`url`, `from`, `to`) and its message (a request line holds the URL). */
export const scrubBreadcrumb = <T extends Sentry.Breadcrumb>(breadcrumb: T): T => {
  const { data, message } = breadcrumb;
  return {
    ...breadcrumb,
    ...(message ? { message: redactQuery(message) } : {}),
    ...(data
      ? {
          data: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, redactValue(value)])),
        }
      : {}),
  };
};

const DROPPED_INTEGRATIONS = ['Console', 'OnUnhandledRejection', 'ProcessSession'];

/**
 * Picks the default Node integrations that we want. Console breadcrumbs are dropped: log lines can hold
 * request data. Sessions are dropped: they only count releases, and GlitchTip does not need them.
 * Unhandled rejections use `strict` mode: the process logs and exits, as plain Node does
 * (Sentry's own default `warn` would keep the process alive).
 * @param defaults - Integrations Sentry would use.
 */
export const selectIntegrations = (defaults: Integration[]): Integration[] => {
  const sentry = loadSentry();
  return [
    ...defaults.filter(({ name }) => !DROPPED_INTEGRATIONS.includes(name)),
    sentry.onUnhandledRejectionIntegration({ mode: 'strict' }),
  ];
};

export const buildNodeOptions = (
  { appName, release }: ErrorTrackingOptions,
  dsn: string,
  env: NodeJS.ProcessEnv = process.env,
): Sentry.NodeOptions => ({
  dsn,
  release,
  environment: env.NODE_ENV ?? 'development',
  dataCollection: PRIVATE_DATA_COLLECTION,
  // No tracing, and no trace headers on outgoing requests.
  // Errors are captured by hand with captureError; the default integrations still catch what nobody handles.
  tracePropagationTargets: [],
  integrations: selectIntegrations,
  initialScope: { tags: { app: appName } },
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
});

/**
 * Starts error reporting for uncaught exceptions and unhandled rejections. Does nothing without a valid
 * `SENTRY_DSN`, so dev, tests and local runs send nothing, and nothing when Sentry already runs.
 * The SDK is loaded here, and only after the DSN is valid. Call it first in `main.ts`.
 * @param options - App name and release.
 * @param env - Environment to read (a test passes its own).
 * @param deps - Sentry init and "is it running" check (a test passes mocks).
 * @returns true when reporting is on.
 */
export const initErrorTracking = (
  options: ErrorTrackingOptions,
  env: NodeJS.ProcessEnv = process.env,
  {
    init = (nodeOptions: Sentry.NodeOptions) => loadSentry().init(nodeOptions),
    isRunning = () => Boolean(loadSentry().getClient()),
  } = {},
): boolean => {
  const dsn = getSentryDsn(env);
  if (!dsn || isRunning()) return false;
  init(buildNodeOptions(options, dsn, env));
  return true;
};

/**
 * Reports an error that the app handled itself (a 500 answer, a failed background job). Does nothing when
 * error tracking is off, or not started yet. App code calls this and never imports Sentry.
 * @param error - What went wrong.
 * @param context - Extra facts shown on the issue. Never put secrets or personal data here.
 */
export const captureError = (error: unknown, context?: ErrorContext): void => {
  sentryModule?.captureException(error, context ? { extra: context } : undefined);
};

/**
 * Logs a failure the app handled itself and reports it with the log message. For catch blocks that answer 500
 * or swallow a failed background job.
 * @param message - Log line, also sent as `message`. Never put secrets here.
 * @param error - What went wrong.
 */
export const reportError = (message: string, error: unknown): void => {
  console.error(message, error);
  captureError(error, { message });
};

export type BrowserErrorTracking = { dsn: string; release: string; tunnel: string; dataCollection: DataCollection };

/**
 * Settings for the browser SDK, rendered into the page.
 * @param release - Same build id as the server release.
 * @param env - Environment to read (a test passes its own).
 * @returns the settings, or null when error tracking is off (the page loads no SDK).
 */
export const browserErrorTracking = (
  release: string,
  env: NodeJS.ProcessEnv = process.env,
): BrowserErrorTracking | null => {
  const dsn = getSentryDsn(env);
  return dsn ? { dsn, release, tunnel: ERROR_TUNNEL_PATH, dataCollection: PRIVATE_DATA_COLLECTION } : null;
};
