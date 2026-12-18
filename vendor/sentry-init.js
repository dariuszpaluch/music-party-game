const stripUrl = (value) => (typeof value === 'string' ? value.replace(/[?#].*$/, '') : value);

const BREADCRUMB_URL_KEYS = ['url', 'from', 'to'];

const UI_CATEGORY = /^ui\./;
const ELEMENT_TAG = /^[a-z][a-z0-9-]*(?=[#.[]|$)/i;

const elementTag = (message) => {
  const last = typeof message === 'string' ? message.split(' > ').pop() : undefined;

  return last?.match(ELEMENT_TAG)?.[0];
};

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

const scrubEvent = (event) => {
  if (!event.request) {
    return event;
  }

  const { query_string: _query, headers, ...request } = event.request;
  const kept = Object.fromEntries(Object.entries(headers ?? {}).filter(([name]) => name.toLowerCase() !== 'referer'));

  return { ...event, request: { ...request, url: stripUrl(request.url), headers: kept } };
};

const DROPPED_INTEGRATIONS = ['Console', 'BrowserSession'];

const selectIntegrations = (defaults) => defaults.filter(({ name }) => !DROPPED_INTEGRATIONS.includes(name));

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
