import type * as Sentry from '@sentry/node';

export const SENTRY_DSN_ENV = 'SENTRY_DSN';
export const ERROR_TUNNEL_PATH = '/api/errors';

export type ErrorTrackingOptions = {
  appName: string;
  /** The browser must use the same value, so both sides group by one release. */
  release: string;
};

export type ErrorContext = Record<string, unknown>;

type SentryModule = typeof Sentry;
type Integration = Extract<NonNullable<Sentry.NodeOptions['integrations']>, unknown[]>[number];
type DataCollection = NonNullable<Sentry.NodeOptions['dataCollection']>;

/** Everything off: the SDK collects no user info, cookies, headers or bodies. */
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

const loadSentry = (): SentryModule => {
  sentryModule ??= require('@sentry/node') as SentryModule;

  return sentryModule;
};

/** The one place that reads and checks the DSN. Returns undefined when tracking is off. A bad value is logged once and treated as off, never thrown. */
export const getSentryDsn = (env: NodeJS.ProcessEnv = process.env): string | undefined => {
  const dsn = env[SENTRY_DSN_ENV]?.trim();

  if (!dsn) {
    return undefined;
  }

  if (parseDsn(dsn)) {
    return dsn;
  }

  if (!warnedDsns.has(dsn)) {
    warnedDsns.add(dsn);
    console.warn(
      `[ErrorTracking] ${SENTRY_DSN_ENV} is not a valid DSN (http(s)://key@host[/prefix]/project-id, numeric, no password, query or hash). Error tracking is off.`,
    );
  }

  return undefined;
};

const DSN_PATTERN = /^(https?):\/\/(\w+)@(\[[:.%\w]+\]|[\w.-]+)(?::(\d+))?\/((?:[\w.-]+\/)*)(\d+)$/;

export type ParsedDsn = { protocol: string; host: string; port: string; pathPrefix: string; projectId: string };

/** Returns undefined when Sentry would not keep the DSN as it is. */
export const parseDsn = (dsn: string): ParsedDsn | undefined => {
  const match = DSN_PATTERN.exec(dsn);

  if (!match) {
    return undefined;
  }

  const [, protocol, , host, port = '', path = '', projectId] = match;

  return { protocol, host, port, pathPrefix: path ? `/${path.slice(0, -1)}` : '', projectId };
};

const SECRET_QUERY_KEYS = ['token', 'key', 'code', 'state'];
const REDACTED = '[redacted]';
const SECRET_QUERY_VALUE = new RegExp(`([?&;](?:${SECRET_QUERY_KEYS.join('|')})=)[^&#;\\s]*`, 'gi');

/** Replaces the value of every secret query key in a URL or a bare query string (`a=1&token=x`). */
export const redactQuery = (text: string): string => {
  const asUrlQuery = `&${text}`;

  return asUrlQuery.replace(SECRET_QUERY_VALUE, `$1${REDACTED}`).slice(1);
};

const redactValue = (value: unknown): unknown => (typeof value === 'string' ? redactQuery(value) : value);

/** Removes credential headers, cookies and the body of the request, and the secret query values of its URL. */
export const scrubEvent = <T extends Sentry.ErrorEvent>(event: T): T => {
  const crumbs = event.breadcrumbs?.map(scrubBreadcrumb);
  const base = crumbs ? { ...event, breadcrumbs: crumbs } : event;

  if (!base.request) {
    return base;
  }

  const { headers, cookies: _cookies, data: _data, ...request } = base.request;
  const cleaned = {
    ...request,
    ...(request.url ? { url: redactQuery(request.url) } : {}),
    ...(typeof request.query_string === 'string' ? { query_string: redactQuery(request.query_string) } : {}),
  };

  if (!headers) {
    return { ...base, request: cleaned };
  }

  const kept = Object.fromEntries(
    Object.entries(headers).filter(([name]) => !['authorization', 'cookie'].includes(name.toLowerCase())),
  );

  return { ...base, request: { ...cleaned, headers: kept } };
};

/** Redacts secret query values in the message and in the data of a breadcrumb. */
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
  tracePropagationTargets: [],
  integrations: selectIntegrations,
  initialScope: { tags: { app: appName } },
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
});

/** Call it first in `main.ts`. Returns false, and loads no SDK, without a valid `SENTRY_DSN` or when Sentry already runs. */
export const initErrorTracking = (
  options: ErrorTrackingOptions,
  env: NodeJS.ProcessEnv = process.env,
  {
    init = (nodeOptions: Sentry.NodeOptions) => loadSentry().init(nodeOptions),
    isRunning = () => Boolean(loadSentry().getClient()),
  } = {},
): boolean => {
  const dsn = getSentryDsn(env);

  if (!dsn || isRunning()) {
    return false;
  }

  init(buildNodeOptions(options, dsn, env));

  return true;
};

/** Does nothing when error tracking is off or not started. Never put secrets or personal data in `context`: it goes to the issue. */
export const captureError = (error: unknown, context?: ErrorContext): void => {
  sentryModule?.captureException(error, context ? { extra: context } : undefined);
};

export type BrowserErrorTracking = { dsn: string; release: string; tunnel: string; dataCollection: DataCollection };

/** Returns null when error tracking is off: the page loads no SDK. */
export const browserErrorTracking = (
  release: string,
  env: NodeJS.ProcessEnv = process.env,
): BrowserErrorTracking | null => {
  const dsn = getSentryDsn(env);

  return dsn ? { dsn, release, tunnel: ERROR_TUNNEL_PATH, dataCollection: PRIVATE_DATA_COLLECTION } : null;
};
