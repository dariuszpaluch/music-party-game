import type { Request } from 'express';

/** Value of a request cookie, or undefined. Express has no cookie parser in this app. */
export const readCookie = (req: Request, name: string): string | undefined => {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');

    if (at === -1 || part.slice(0, at).trim() !== name) {
      continue;
    }

    try {
      return decodeURIComponent(part.slice(at + 1).trim());
    } catch {
      return undefined;
    }
  }

  return undefined;
};

/**
 * Options of both cookies (host key, seat token). HttpOnly: page scripts cannot read them. SameSite=Strict: another
 * site cannot make the browser send them. No `Secure`: the game runs on a plain-http home network, where a browser
 * would not store a Secure cookie at all.
 */
export const secretCookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: false,
} as const;
