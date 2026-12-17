import type { AvatarId } from '../../shared/avatars';
import { JOIN_ERRORS, type JoinError, type Seat } from '../../shared/game';
import type { JoinProblem } from '../shared/i18n';

const TOKEN_HEADER = 'X-Player-Token';
const HTTP_NOT_FOUND = 404;

const isJoinError = (value: unknown): value is JoinError => JOIN_ERRORS.some((code) => code === value);

export class JoinFailure extends Error {
  constructor(readonly problem: JoinProblem) {
    super(problem);
  }
}

/** @throws JoinFailure with the refusal code, or `failed` for a network or server problem. */
export const joinGame = async (name: string, avatar?: AvatarId): Promise<Seat> => {
  let res: Response;

  try {
    res = await fetch('/api/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, avatar }),
    });
  } catch {
    throw new JoinFailure('failed');
  }

  const body: unknown = await res.json().catch(() => undefined);

  if (res.ok) {
    return body as Seat;
  }

  const code = typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined;

  throw new JoinFailure(isJoinError(code) ? code : 'failed');
};

/** The seat may have been removed or the game reset. False only when the server said so; true also when offline. */
export const seatExists = (token: string): Promise<boolean> =>
  fetch('/api/player/view', { headers: { [TOKEN_HEADER]: token } })
    .then((res) => res.status !== HTTP_NOT_FOUND)
    .catch(() => true);

/**
 * Asks the server to set the cookie the stream needs (`POST /api/player/session`). `gone`: the server does not know the
 * seat. `failed`: offline or a server problem; the caller tries again.
 */
export const openSession = (token: string): Promise<'ok' | 'gone' | 'failed'> =>
  fetch('/api/player/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [TOKEN_HEADER]: token },
  })
    .then(({ ok, status }) => {
      if (ok) {
        return 'ok';
      }

      return status === HTTP_NOT_FOUND ? 'gone' : 'failed';
    })
    .catch(() => 'failed');

/** None when the server cannot be reached (the join then checks the pick again). */
export const fetchTakenAvatars = (): Promise<AvatarId[]> =>
  fetch('/api/avatars')
    .then((res) => res.json() as Promise<{ taken: AvatarId[] }>)
    .then(({ taken }) => taken)
    .catch(() => []);
