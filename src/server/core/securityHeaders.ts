import type { RequestHandler } from 'express';

/**
 * The Content-Security-Policy every app gets. Every directive an app may extend is listed, so an extra source never
 * replaces the `default-src` fallback by accident.
 */
const BASE_CSP = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  // Inline styles are allowed: pages set `style=` in HTML strings, and CSS cannot run code
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  'font-src': ["'self'", 'https://fonts.gstatic.com'],
  'img-src': ["'self'", 'data:', 'blob:'],
  'media-src': ["'self'"],
  'connect-src': ["'self'"],
  'frame-src': ["'self'"],
  'frame-ancestors': ["'none'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
};

export type CspDirective = keyof typeof BASE_CSP;
/** Extra CSP sources per directive, added to the core policy, e.g. `{ 'img-src': ['https:'] }`. */
export type CspSources = Partial<Record<CspDirective, string[]>>;

/**
 * The Content-Security-Policy header value: the core policy plus the app's extra sources.
 * @param extra - Extra sources per directive. An extra source replaces `'none'`, which must stand alone.
 */
export const contentSecurityPolicy = (extra: CspSources = {}): string =>
  (Object.entries(BASE_CSP) as [CspDirective, string[]][])
    .map(([directive, sources]) => {
      const added = extra[directive] ?? [];
      const all = added.length ? [...sources.filter((source) => source !== "'none'"), ...added] : sources;
      return `${directive} ${all.join(' ')}`;
    })
    .join('; ');

/**
 * Middleware that sets the security headers on every response: CSP, no MIME sniffing, no framing by other sites,
 * the referrer only as the origin to other sites, and no reading of the app's files by other sites.
 * The referrer policy keeps the origin because YouTube embeds refuse to play without it.
 * @param csp - Extra CSP sources of the app.
 */
export const securityHeaders = (csp: CspSources = {}): RequestHandler => {
  const policy = contentSecurityPolicy(csp);
  // Old browsers know only X-Frame-Options; keep it in line with frame-ancestors
  const frameOptions = csp['frame-ancestors']?.length ? 'SAMEORIGIN' : 'DENY';
  return (_req, res, next) => {
    res.setHeader('Content-Security-Policy', policy);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', frameOptions);
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    next();
  };
};
