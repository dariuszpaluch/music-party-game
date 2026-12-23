import type { RequestHandler } from 'express';
import { constants } from 'http2';
import { isIP } from 'net';

const ERROR_TUNNEL_PATH = '/api/errors';

const HOST_HEADER = /^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(:\d{1,5})?$/i;

const hostNameOf = (host: string | undefined): string | undefined => {
  const match = host && HOST_HEADER.exec(host);

  return match ? match[1].toLowerCase().replace(/^\[(.*)\]$/, '$1') : undefined;
};

const publicHostOf = (publicUrl: string | undefined): string | undefined =>
  publicUrl && URL.canParse(publicUrl) ? hostNameOf(new URL(publicUrl).host) : undefined;

/** Blocks DNS rebinding: only an IP address, `localhost` or the host of a public URL pass, on any port. */
export const isAllowedHost = (host: string | undefined, ...publicUrls: (string | undefined)[]): boolean => {
  const name = hostNameOf(host);

  if (!name) {
    return false;
  }

  return isIP(name) !== 0 || name === 'localhost' || publicUrls.some((url) => name === publicHostOf(url));
};

/** True for the host the request came to, or the host of a public URL (behind a proxy). */
export const isSameOrigin = (
  origin: string,
  host: string | undefined,
  ...publicUrls: (string | undefined)[]
): boolean => {
  if (!URL.canParse(origin)) {
    return false;
  }

  const { host: originHost } = new URL(origin);

  return (
    originHost === host?.toLowerCase() ||
    publicUrls.some((url) => url && URL.canParse(url) && originHost === new URL(url).host)
  );
};

/** Checks in order: allowed Host (403), same Origin (403; no `Origin` passes), JSON body of every POST (415). */
export const requestGuards = ({ publicUrl, loginUrl }: { publicUrl?: string; loginUrl?: string }): RequestHandler[] => [
  (req, res, next) =>
    isAllowedHost(req.get('host'), publicUrl, loginUrl)
      ? next()
      : void res.status(constants.HTTP_STATUS_FORBIDDEN).json({ error: 'forbidden-host' }),
  (req, res, next) => {
    const origin = req.get('origin');

    if (origin === undefined || isSameOrigin(origin, req.get('host'), publicUrl, loginUrl)) {
      return next();
    }

    res.status(constants.HTTP_STATUS_FORBIDDEN).json({ error: 'forbidden-origin' });
  },
  (req, res, next) => {
    if (req.method !== 'POST' || req.path === ERROR_TUNNEL_PATH || req.is('application/json')) {
      return next();
    }

    res.status(constants.HTTP_STATUS_UNSUPPORTED_MEDIA_TYPE).json({ error: 'unsupported-media-type' });
  },
];
