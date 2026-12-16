import * as Sentry from '@sentry/node';
import { readFileSync } from 'fs';
import { createServer, get } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'path';

import {
  PRIVATE_DATA_COLLECTION,
  browserErrorTracking,
  buildNodeOptions,
  getSentryDsn,
  initErrorTracking,
  scrubEvent,
  selectIntegrations,
} from './errorTracking';

const DSN = 'http://key@glitchtip:3000/1';
const FAKE_WEBHOOK_ID = 'synthetic-ha-id';
const FAKE_ACCOUNT_ID = 'fake-account-id';
const FAKE_SESSION_ID = 'fake-session-id';
const options = { appName: 'example-app', release: 'abc123' };

/**
 * Sentry's own round trip (string -> DSN -> string), the form it writes into the envelope header.
 * `@sentry/core` is not a direct dependency, so it is resolved from `@sentry/node`.
 * @returns a function that gives the DSN string the installed SDK would use.
 */
const sdkDsn = (): ((dsn: string) => string | undefined) => {
  const corePath = require.resolve('@sentry/core', { paths: [require.resolve('@sentry/node')] });
  const { dsnFromString, dsnToString } = require(corePath) as {
    dsnFromString: (dsn: string) => unknown;
    dsnToString: (dsn: unknown) => string;
  };
  return (dsn) => {
    const parsed = dsnFromString(dsn);
    return parsed ? dsnToString(parsed) : undefined;
  };
};

describe('getSentryDsn', () => {
  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('trims the value and treats empty as off', () => {
    expect(getSentryDsn({ SENTRY_DSN: `  ${DSN}\n` })).toBe(DSN);
    expect(getSentryDsn({ SENTRY_DSN: '  ' })).toBeUndefined();
    expect(getSentryDsn({})).toBeUndefined();
  });

  it('accepts the shapes that Sentry keeps unchanged, and returns them as they are', () => {
    const dsnFromString = sdkDsn();
    for (const good of [
      DSN,
      'https://abc123@example.com/42',
      'https://k@example.com:8443/prefix/sub/12',
      'http://k@[::1]:3000/5',
    ]) {
      expect(getSentryDsn({ SENTRY_DSN: good })).toBe(good);
      expect(dsnFromString(good)).toBe(good);
    }
  });

  it.each([
    ['a non-numeric project id', 'http://key@glitchtip:3000/not-a-number'],
    ['a trailing slash', 'http://key@glitchtip:3000/1/'],
    ['a query string', 'http://key@glitchtip:3000/1?x=1'],
    ['a hash', 'http://key@glitchtip:3000/1#h'],
    ['a password', 'http://key:secret@glitchtip:3000/1'],
    ['no public key', 'http://glitchtip:3000/1'],
    ['a project id with letters after the digits', 'http://key@glitchtip:3000/12abc'],
  ])('rejects %s', (_name, bad) => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(getSentryDsn({ SENTRY_DSN: bad })).toBeUndefined();
  });

  it('turns a malformed DSN off with a warning instead of throwing', () => {
    for (const bad of ['not a url', 'ftp://key@host/1', 'http://host/1', 'http://key@host/']) {
      expect(getSentryDsn({ SENTRY_DSN: bad })).toBeUndefined();
    }
    expect(console.warn).toHaveBeenCalled();
  });
});

describe('initErrorTracking', () => {
  it('does nothing without a DSN', () => {
    const init = jest.fn();
    expect(initErrorTracking(options, {}, { init })).toBe(false);
    expect(initErrorTracking(options, { SENTRY_DSN: '  ' }, { init })).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it('does nothing with a malformed DSN', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const init = jest.fn();
    expect(initErrorTracking(options, { SENTRY_DSN: 'nonsense' }, { init })).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it('does not start a second time when Sentry already runs', () => {
    const init = jest.fn();
    expect(initErrorTracking(options, { SENTRY_DSN: DSN }, { init, isRunning: () => true })).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it('starts Sentry with the DSN, the release, no private data and no tracing', () => {
    const init = jest.fn();
    const env = { SENTRY_DSN: DSN, NODE_ENV: 'production' };
    expect(initErrorTracking(options, env, { init, isRunning: () => false })).toBe(true);
    const sent = init.mock.calls[0][0] as Sentry.NodeOptions;
    expect(sent).toMatchObject({
      dsn: DSN,
      release: 'abc123',
      environment: 'production',
      dataCollection: PRIVATE_DATA_COLLECTION,
      initialScope: { tags: { app: 'example-app' } },
      tracePropagationTargets: [],
      beforeSend: scrubEvent,
    });
    expect(sent.tracesSampleRate).toBeUndefined();
  });
});

describe('scrubEvent', () => {
  const event = {
    type: undefined,
    message: 'boom',
    request: {
      url: 'http://app/api/words',
      method: 'POST',
      headers: { Authorization: 'Bearer x', cookie: 'sid=1', 'Content-Type': 'application/json' },
      cookies: { sid: '1' },
      data: { word: 'secret' },
    },
  } satisfies Sentry.ErrorEvent;

  it('removes authorization and cookie headers, cookies and the body', () => {
    expect(scrubEvent(event).request).toEqual({
      url: 'http://app/api/words',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
  });

  it('does not add headers to a request that has none', () => {
    const noHeaders = { type: undefined, request: { url: 'http://app/', data: 'x' } } satisfies Sentry.ErrorEvent;
    expect(scrubEvent(noHeaders).request).toEqual({ url: 'http://app/' });
  });

  it('keeps an event without a request as it is', () => {
    const plain = { type: undefined, message: 'boom' } satisfies Sentry.ErrorEvent;
    expect(scrubEvent(plain)).toBe(plain);
  });
});

describe('selectIntegrations', () => {
  it('drops the process session integration', () => {
    const names = selectIntegrations([{ name: 'Http' }, { name: 'ProcessSession' }]).map(({ name }) => name);
    expect(names).toEqual(['Http', 'OnUnhandledRejection']);
  });

  it('drops Console and the default rejection handler, and adds the strict one', () => {
    const defaults = [{ name: 'Http' }, { name: 'Console' }, { name: 'OnUnhandledRejection' }];
    const names = selectIntegrations(defaults).map(({ name }) => name);
    expect(names).toEqual(['Http', 'OnUnhandledRejection']);
    expect(selectIntegrations(defaults)).not.toContain(defaults[2]);
  });
});

describe('lazy SDK loading', () => {
  /**
   * Loads `./errorTracking` in a fresh module registry, with a `@sentry/node` mock that records "was loaded".
   * @returns the module and the loaded flag.
   */
  const isolated = () => {
    const state = { loaded: false, captured: jest.fn(), init: jest.fn() };
    let tracking: typeof import('./errorTracking') | undefined;
    jest.isolateModules(() => {
      jest.doMock('@sentry/node', () => {
        state.loaded = true;
        return {
          init: state.init,
          getClient: () => undefined,
          captureException: state.captured,
          onUnhandledRejectionIntegration: () => ({ name: 'OnUnhandledRejection' }),
        };
      });
      tracking = require('./errorTracking') as typeof import('./errorTracking');
    });
    return { state, tracking: tracking as typeof import('./errorTracking') };
  };

  afterEach(() => {
    jest.dontMock('@sentry/node');
    jest.restoreAllMocks();
    // The SDK is required lazily, outside isolateModules, so the mock lands in the main registry
    jest.resetModules();
  });

  it('does not load @sentry/node when the module is imported', () => {
    expect(isolated().state.loaded).toBe(false);
  });

  it('does not load @sentry/node without a DSN, with an empty or with a malformed one', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { state, tracking } = isolated();
    for (const env of [{}, { SENTRY_DSN: '  ' }, { SENTRY_DSN: 'nonsense' }]) {
      expect(tracking.initErrorTracking(options, env)).toBe(false);
    }
    expect(state.loaded).toBe(false);
  });

  it('does not load @sentry/node when the whole core is imported', () => {
    let loaded = false;
    jest.isolateModules(() => {
      jest.doMock('@sentry/node', () => {
        loaded = true;
        return {};
      });
      require('./index');
    });
    expect(loaded).toBe(false);
  });

  it('captureError before init is a safe no-op that does not load the SDK', () => {
    const { state, tracking } = isolated();
    expect(() => tracking.captureError(new Error('early'), { a: 1 })).not.toThrow();
    expect(state.loaded).toBe(false);
    expect(state.captured).not.toHaveBeenCalled();
  });

  it('loads the SDK once the DSN is valid, then captureError reports', () => {
    const { state, tracking } = isolated();
    expect(tracking.initErrorTracking(options, { SENTRY_DSN: DSN })).toBe(true);
    expect(state.loaded).toBe(true);
    expect(state.init).toHaveBeenCalledTimes(1);
    const error = new Error('late');
    tracking.captureError(error, { listId: 1 });
    expect(state.captured).toHaveBeenCalledWith(error, { extra: { listId: 1 } });
  });

  it('reportError logs the failure and reports it with the message', () => {
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { state, tracking } = isolated();
    tracking.initErrorTracking(options, { SENTRY_DSN: DSN });
    const error = new Error('save broke');
    tracking.reportError('[App] save failed:', error);
    expect(errorLog).toHaveBeenCalledWith('[App] save failed:', error);
    expect(state.captured).toHaveBeenCalledWith(error, { extra: { message: '[App] save failed:' } });
  });
});

describe('browserErrorTracking', () => {
  it('is null without a DSN', () => {
    expect(browserErrorTracking('abc123', {})).toBeNull();
  });

  it('gives the SDK settings with the tunnel and the release', () => {
    expect(browserErrorTracking('abc123', { SENTRY_DSN: DSN })).toEqual({
      dsn: DSN,
      release: 'abc123',
      tunnel: '/api/errors',
      dataCollection: PRIVATE_DATA_COLLECTION,
    });
  });
});

describe('vendored browser bundle', () => {
  it('has the same version as @sentry/node', () => {
    const bundle = readFileSync(path.join(__dirname, '..', '..', '..', 'vendor', 'sentry-browser.min.js'), 'utf8');
    const { version } = JSON.parse(readFileSync(require.resolve('@sentry/node/package.json'), 'utf8')) as {
      version: string;
    };
    expect(bundle.split('\n', 1)[0]).toContain(`@sentry/browser ${version} `);
  });
});

describe('real SDK with the real options', () => {
  type Handler = (...args: unknown[]) => void;
  const handlers: Record<string, Handler> = {};
  const bodies: string[] = [];

  /**
   * Starts the real SDK with the app's options and a transport that keeps what would be sent.
   * `process.on` is faked so the SDK does not hook the Jest process.
   */
  const startSdk = () => {
    jest.spyOn(process, 'on').mockImplementation(((event: string, handler: Handler) => {
      handlers[event] = handler;
      return process;
    }) as typeof process.on);
    Sentry.init({
      ...buildNodeOptions(options, DSN, { NODE_ENV: 'test' }),
      transport: (transportOptions) =>
        Sentry.createTransport(transportOptions, async (request) => {
          bodies.push(typeof request.body === 'string' ? request.body : Buffer.from(request.body).toString());
          return { statusCode: 200 };
        }),
    });
  };

  beforeEach(() => {
    bodies.length = 0;
    // Before startSdk: the SDK wraps console.log, so it must wrap the silent version
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    startSdk();
  });
  afterEach(async () => {
    await Sentry.close();
    jest.restoreAllMocks();
  });

  type SentEvent = { request?: Record<string, unknown>; user?: unknown; breadcrumbs?: { message?: string }[] };

  /**
   * The last event the transport got. Stack frames carry source lines, so the checks read fields, not raw text.
   * @returns the parsed event.
   */
  const lastEvent = (): SentEvent => {
    const lines = bodies.join('\n').split('\n');
    const at = lines.map((line) => line === '{"type":"event"}').lastIndexOf(true);
    return JSON.parse(lines[at + 1]) as SentEvent;
  };

  it('sends no cookies, authorization, body, query string or user from a request scope', async () => {
    Sentry.withIsolationScope((scope) => {
      scope.setSDKProcessingMetadata({
        normalizedRequest: {
          url: 'http://app/api/lookup?q=sekret-slowo',
          method: 'POST',
          query_string: 'q=sekret-slowo',
          headers: { authorization: 'Bearer top-token', cookie: 'sid=top-cookie', 'x-profile': 'd' },
          cookies: { sid: 'top-cookie' },
          data: '{"word":"sekret-body"}',
        },
      });
      Sentry.captureException(new Error('boom'));
    });
    await Sentry.flush(2000);
    const event = lastEvent();
    expect(event.request).toEqual({ method: 'POST', url: 'http://app/api/lookup' });
    expect(event.user).toBeUndefined();
  });

  it('sends no console breadcrumbs', async () => {
    console.log('secret log line');
    Sentry.captureException(new Error('boom'));
    await Sentry.flush(2000);
    expect(lastEvent().breadcrumbs ?? []).toEqual([]);
  });

  it('keeps ordinary HTTP breadcrumbs but never stores or sends private URLs', async () => {
    const server = createServer((_req, res) => res.end());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const webhook = `${base}/api/webhook/${FAKE_WEBHOOK_ID}`;
      const unrelated = `${base}/healthz`;
      const bank = `http://api.bank-example.com:${(server.address() as AddressInfo).port}`;
      const account = `${bank}/accounts/${FAKE_ACCOUNT_ID}/transactions`;
      const session = `${bank}/sessions/${FAKE_SESSION_ID}`;
      const httpCrumb = expect.objectContaining({
        category: 'http',
        data: expect.objectContaining({ url: unrelated }),
      });
      await Sentry.withIsolationScope(async (scope) => {
        for (const url of [webhook, account, session, unrelated]) {
          await new Promise<void>((resolve, reject) => {
            get(url, { family: 4, lookup: (_hostname, _options, done) => done(null, '127.0.0.1', 4) }, (res) =>
              res.resume().once('end', resolve),
            ).once('error', reject);
          });
        }
        for (const url of [webhook, unrelated]) {
          await (await fetch(url)).text();
        }
        expect(scope.getScopeData().breadcrumbs).toEqual([httpCrumb, httpCrumb]);
        Sentry.captureException(new Error('Local request failed'));
      });
      await Sentry.flush(2000);
      expect(lastEvent().breadcrumbs).toEqual([httpCrumb, httpCrumb]);
      expect(bodies.join('\n')).not.toContain(FAKE_WEBHOOK_ID);
      expect(bodies.join('\n')).not.toContain(FAKE_ACCOUNT_ID);
      expect(bodies.join('\n')).not.toContain(FAKE_SESSION_ID);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('removes private URLs from explicit event data and keeps other telemetry', async () => {
    const webhook = `http://ha.invalid/api/webhook/${FAKE_WEBHOOK_ID}`;
    const bank = 'https://api.bank-example.com/accounts/example-account/balances';
    const unrelated = { category: 'http', data: { url: 'https://other.invalid/accounts/example/balances' } };
    Sentry.captureEvent({
      message: 'Example event',
      request: { method: 'POST', url: bank },
      breadcrumbs: [{ category: 'http', data: { url: webhook } }, { category: 'http', data: { url: bank } }, unrelated],
    });
    await Sentry.flush(2000);

    expect(lastEvent()).toMatchObject({
      message: 'Example event',
      breadcrumbs: [unrelated],
      request: { method: 'POST' },
    });
    expect(bodies.join('\n')).not.toContain(FAKE_WEBHOOK_ID);
    expect(bodies.join('\n')).not.toContain('example-account');
  });

  it('keeps Node behavior for an unhandled rejection: report it, then exit', async () => {
    const exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as typeof process.exit);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    handlers.unhandledRejection(new Error('rejected'), Promise.resolve());
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(lastEvent()).toBeDefined();
    expect(bodies.join('\n')).toContain('"value":"rejected"');
    expect(exit).toHaveBeenCalledWith(1);
  });
});
