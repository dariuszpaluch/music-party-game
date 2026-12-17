// Starts the Sentry browser SDK (`/vendor/sentry.js`, loaded before this file). Plain JavaScript on purpose:
// the browser runs it as it is, and sentry-init.test.ts runs the same file in a sandbox.
// Settings (dsn, release, tunnel, dataCollection) come as JSON in the `data-sentry` attribute of the script tag.
// Query strings and hashes can hold personal data (a search text), so they are cut from every URL.

/**
 * Cuts the query string and the hash from a URL or a path.
 * @param {unknown} value - Anything; only strings are changed.
 * @returns {unknown}
 */
const stripUrl = (value) => (typeof value === 'string' ? value.replace(/[?#].*$/, '') : value);

const BREADCRUMB_URL_KEYS = ['url', 'from', 'to'];

const UI_CATEGORY = /^ui\./;
const ELEMENT_TAG = /^[a-z][a-z0-9-]*(?=[#.[]|$)/i;

/**
 * Reduces the message of a `ui.*` breadcrumb to the tag of the clicked element. The SDK writes a selector with
 * the values of `aria-label`, `name`, `title` and `alt`, and those can hold personal data.
 * @param {string | undefined} message - Selector like `main > button.save[aria-label="Delete Alice"]`.
 * @returns {string | undefined} the tag (`button`), or undefined when none can be read.
 */
const elementTag = (message) => {
  const last = typeof message === 'string' ? message.split(' > ').pop() : undefined;

  return last?.match(ELEMENT_TAG)?.[0];
};

/**
 * Scrubs a breadcrumb: cuts the query and the hash from its URLs (fetch, xhr, navigation) and reduces the message
 * of UI breadcrumbs to the element tag.
 * @param {{ category?: string, message?: string, data?: Record<string, unknown> }} breadcrumb - Breadcrumb about to be stored.
 * @returns {object}
 */
const scrubBreadcrumb = (breadcrumb) => {
  const { message, ...rest } = breadcrumb;
  const crumb = UI_CATEGORY.test(breadcrumb.category ?? '') ? { ...rest, message: elementTag(message) } : breadcrumb;

  if (!crumb.data) {
    return crumb;
  }

  const data = { ...crumb.data };

  for (const key of BREADCRUMB_URL_KEYS) {
    if (key in data) {
      data[key] = stripUrl(data[key]);
    }
  }

  return { ...crumb, data };
};

/**
 * Removes the query and the hash from the page URL of an event and drops the query string and the referrer.
 * @param {{ request?: { url?: string, query_string?: unknown, headers?: Record<string, string> } }} event - Event about to be sent.
 * @returns {object}
 */
const scrubEvent = (event) => {
  if (!event.request) {
    return event;
  }

  const { query_string: _query, headers, ...request } = event.request;
  const kept = Object.fromEntries(Object.entries(headers ?? {}).filter(([name]) => name.toLowerCase() !== 'referer'));

  return { ...event, request: { ...request, url: stripUrl(request.url), headers: kept } };
};

const DROPPED_INTEGRATIONS = ['Console', 'BrowserSession'];

/**
 * Default integrations without `Console` and `BrowserSession`. Console breadcrumbs hold the logged text and the raw
 * arguments, which can carry personal data. `BrowserSession` sends a `session` envelope on every page view, which
 * would use up the tunnel's rate limit. The other breadcrumb kinds (fetch, clicks, navigation) stay.
 * @param {{ name: string }[]} defaults - Integrations the SDK would use.
 * @returns {{ name: string }[]}
 */
const selectIntegrations = (defaults) => defaults.filter(({ name }) => !DROPPED_INTEGRATIONS.includes(name));

/**
 * Starts the SDK when it is there (offline, the script may be missing).
 * @param {{ Sentry?: { init: (options: object) => void } }} scope - Where `Sentry` lives.
 * @param {string | undefined} json - Settings JSON from the script tag.
 */
const start = (scope, json) => {
  if (!scope.Sentry || !json) {
    return;
  }

  scope.Sentry.init({
    ...JSON.parse(json),
    integrations: selectIntegrations,
    beforeBreadcrumb: scrubBreadcrumb,
    beforeSend: scrubEvent,
  });
};

start(globalThis, globalThis.document?.currentScript?.dataset.sentry);
