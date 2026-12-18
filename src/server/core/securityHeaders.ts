import type { RequestHandler } from 'express';

const BASE_CSP = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'", "'unsafe-inline'"],
  'font-src': ["'self'"],
  'img-src': ["'self'", 'data:', 'blob:'],
  'media-src': ["'self'"],
  'connect-src': ["'self'"],
  'frame-ancestors': ["'none'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
};

export type CspDirective = keyof typeof BASE_CSP;
export type CspSources = Partial<Record<CspDirective, string[]>>;

/** An extra source of a directive replaces its `'none'`, which must stand alone. */
export const contentSecurityPolicy = (extra: CspSources = {}): string =>
  (Object.entries(BASE_CSP) as [CspDirective, string[]][])
    .map(([directive, sources]) => {
      const added = extra[directive] ?? [];
      const all = added.length ? [...sources.filter((source) => source !== "'none'"), ...added] : sources;

      return `${directive} ${all.join(' ')}`;
    })
    .join('; ');

/** Sets the security headers on every response. */
export const securityHeaders = (csp: CspSources = {}): RequestHandler => {
  const policy = contentSecurityPolicy(csp);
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
