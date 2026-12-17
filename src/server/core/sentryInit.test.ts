import { readFileSync } from 'fs';
import path from 'path';
import vm from 'vm';

type Crumb = { category: string; message?: string; data?: Record<string, unknown> };
type BrowserEvent = {
  message: string;
  request?: { url?: string; query_string?: string; headers?: Record<string, string> };
};
type FakeSentry = {
  init: (options: InitOptions) => void;
};
type InitOptions = {
  integrations: (defaults: { name: string }[]) => { name: string }[];
  dsn: string;
  beforeBreadcrumb: (crumb: Crumb) => Crumb;
  beforeSend: (event: BrowserEvent) => BrowserEvent;
};

const script = readFileSync(path.join(__dirname, '..', '..', '..', 'vendor', 'sentry-init.js'), 'utf8');
const settings = { dsn: 'http://key@host/1', release: 'r1', tunnel: '/api/errors' };

/**
 * Runs the browser start script in a sandbox with a fake `Sentry` and a fake script tag.
 * @param sentry - Fake SDK, or undefined for "script missing".
 * @param json - Content of `data-sentry`.
 */
const run = (sentry: FakeSentry | undefined, json: string | undefined = JSON.stringify(settings)) =>
  vm.runInNewContext(script, { Sentry: sentry, document: { currentScript: { dataset: { sentry: json } } } });

/** Starts the script and returns the options it gave to `Sentry.init`. */
const started = (): InitOptions => {
  const init = jest.fn();
  run({ init });

  return init.mock.calls[0][0] as InitOptions;
};

describe('browser start script', () => {
  it('passes the settings from the tag to Sentry.init', () => {
    expect(started()).toMatchObject(settings);
  });

  it('does nothing when the SDK or the settings are missing', () => {
    expect(() => run(undefined)).not.toThrow();
    const init = jest.fn();
    run({ init }, '');
    expect(init).not.toHaveBeenCalled();
  });

  it('drops the Console integration and keeps the others', () => {
    const { integrations } = started();
    const defaults = [{ name: 'GlobalHandlers' }, { name: 'Console' }, { name: 'Breadcrumbs' }];
    expect(integrations(defaults).map(({ name }) => name)).toEqual(['GlobalHandlers', 'Breadcrumbs']);
  });

  it('drops the BrowserSession integration, so a page view sends no session envelope', () => {
    const { integrations } = started();
    const defaults = [{ name: 'BrowserSession' }, { name: 'GlobalHandlers' }, { name: 'Console' }];
    expect(integrations(defaults).map(({ name }) => name)).toEqual(['GlobalHandlers']);
  });

  it('reduces the message of a ui.click breadcrumb to the element tag', () => {
    const { beforeBreadcrumb } = started();
    const message = 'body > main#app > button.save[aria-label="Delete Alice"][name="alice"][title="Remove Alice"]';
    expect(beforeBreadcrumb({ category: 'ui.click', message })).toEqual({ category: 'ui.click', message: 'button' });
    expect(beforeBreadcrumb({ category: 'ui.input', message: 'input[name="email"]' }).message).toBe('input');
    expect(beforeBreadcrumb({ category: 'ui.click', message: 'my-icon[title="x"]' }).message).toBe('my-icon');
  });

  it('drops a ui message from which no tag can be read, and keeps the other breadcrumbs as they are', () => {
    const { beforeBreadcrumb } = started();
    expect(beforeBreadcrumb({ category: 'ui.click', message: 'a[title="x > y"]' }).message).toBeUndefined();
    expect(beforeBreadcrumb({ category: 'ui.click' }).message).toBeUndefined();
    const navigation = { category: 'navigation', message: 'kept' };
    expect(beforeBreadcrumb(navigation)).toEqual(navigation);
  });

  it('cuts the query and the hash from breadcrumb URLs', () => {
    const { beforeBreadcrumb } = started();
    const crumb: Crumb = {
      category: 'fetch',
      data: { url: '/api/lookup?q=sekret#x', from: '/lists/1?a=b', to: '/lists/2#top', status_code: 200 },
    };
    expect(beforeBreadcrumb(crumb).data).toEqual({
      url: '/api/lookup',
      from: '/lists/1',
      to: '/lists/2',
      status_code: 200,
    });
    expect(beforeBreadcrumb({ category: 'ui.click' })).toEqual({ category: 'ui.click' });
  });

  it('cuts the query and hash from the page URL of an event and drops the query string and the referrer', () => {
    const { beforeSend } = started();
    const event = beforeSend({
      message: 'boom',
      request: {
        url: 'https://mm.example/lists/1?q=sekret#h',
        query_string: 'q=sekret',
        headers: { Referer: 'https://mm.example/?q=x', 'User-Agent': 'UA' },
      },
    });
    expect(event.request).toEqual({ url: 'https://mm.example/lists/1', headers: { 'User-Agent': 'UA' } });
    expect(beforeSend({ message: 'no request' })).toEqual({ message: 'no request' });
  });
});
