import { GAME_ERRORS } from '../../shared/game';
import type { GameProblem } from './i18n';

/** The `error` in the body of a refused answer, undefined when there is none. */
export const errorOf = async (res: Response): Promise<unknown> => {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;

  return body?.error;
};

/** The code of a refused answer, `failed` when it is not one of `codes`. */
export const refusalOf = async <Code extends string>(
  res: Response,
  codes: readonly Code[],
): Promise<Code | 'failed'> => {
  const error = await errorOf(res);

  return codes.find((code) => code === error) ?? 'failed';
};

/** Resolves to the refusal code of the server, `failed` when offline, or null when the server took the request. */
export const sendRequest = async <Code extends string>(
  url: string,
  init: RequestInit,
  codes: readonly Code[],
): Promise<Code | 'failed' | null> => {
  try {
    const res = await fetch(url, init);

    return res.ok ? null : await refusalOf(res, codes);
  } catch {
    return 'failed';
  }
};

export const jsonPost = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

export const postAction = (
  url: string,
  body: unknown = {},
  { headers, signal }: { headers?: Record<string, string>; signal?: AbortSignal } = {},
): Promise<GameProblem | null> => sendRequest(url, { ...jsonPost(body, headers), signal }, GAME_ERRORS);
