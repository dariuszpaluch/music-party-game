import type { Request } from 'express';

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

/** For the host key and the seat token: page scripts cannot read them, and another site cannot make the browser send them. */
export const secretCookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: false,
} as const;
