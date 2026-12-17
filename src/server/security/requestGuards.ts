import type { RequestHandler } from 'express';
import { isIP } from 'net';

const HTTP_FORBIDDEN = 403;
const HTTP_UNSUPPORTED_MEDIA_TYPE = 415;
/** The error tunnel forwards the browser SDK's own envelope type, which is not JSON. */
const ERROR_TUNNEL_PATH = '/api/errors';

// A host name or an IP literal in brackets, with an optional port. Anything else (user info, a path) is refused
const HOST_HEADER = /^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(:\d{1,5})?$/i;

/** Name part of a Host header, lower case, without the port and the brackets of IPv6; undefined when malformed. */
const hostNameOf = (host: string | undefined): string | undefined => {
  const match = host && HOST_HEADER.exec(host);

  return match ? match[1].toLowerCase().replace(/^\[(.*)\]$/, '$1') : undefined;
};

const publicHostOf = (publicUrl: string | undefined): string | undefined =>
  publicUrl && URL.canParse(publicUrl) ? hostNameOf(new URL(publicUrl).host) : undefined;

/**
 * Blocks DNS rebinding: a page of another site whose name was pointed at this server's address would send a Host header
 * with that name. The server answers only to an IP address, `localhost` or the host of a public URL, on any port.
 */
export const isAllowedHost = (host: string | undefined, ...publicUrls: (string | undefined)[]): boolean => {
  const name = hostNameOf(host);

  if (!name) {
    return false;
  }

  return isIP(name) !== 0 || name === 'localhost' || publicUrls.some((url) => name === publicHostOf(url));
};

/** The host (with the port) of `origin` is the one the request came to, or the one of a public URL (behind a proxy). */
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

/**
 * The checks of every request, in order: allowed Host (403), same Origin when the browser sends one (403), and a JSON
 * body on every POST (415). A request without `Origin` (a same-origin GET, curl) passes the second check.
 */
export const requestGuards = ({
  publicUrl,
  loginUrl,
}: {
  /** The address of the QR code. */
  publicUrl?: string;
  /** The address of the Spotify login. */
  loginUrl?: string;
}): RequestHandler[] => [
  (req, res, next) =>
    isAllowedHost(req.get('host'), publicUrl, loginUrl)
      ? next()
      : void res.status(HTTP_FORBIDDEN).json({ error: 'forbidden-host' }),
  (req, res, next) => {
    const origin = req.get('origin');

    if (origin === undefined || isSameOrigin(origin, req.get('host'), publicUrl, loginUrl)) {
      return next();
    }

    res.status(HTTP_FORBIDDEN).json({ error: 'forbidden-origin' });
  },
  (req, res, next) => {
    if (req.method !== 'POST' || req.path === ERROR_TUNNEL_PATH || req.is('application/json')) {
      return next();
    }

    res.status(HTTP_UNSUPPORTED_MEDIA_TYPE).json({ error: 'unsupported-media-type' });
  },
];
