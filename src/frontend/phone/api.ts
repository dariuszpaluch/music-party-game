import type { AvatarId } from '../../shared/avatars';
import { JOIN_ERRORS, type JoinError, type JoinedPlayer } from '../../shared/game';
import type { JoinProblem } from '../shared/i18n';
import { PLAYER_KEY_HEADER } from './playerActions';

const HTTP_NOT_FOUND = 404;

const isJoinError = (value: unknown): value is JoinError => JOIN_ERRORS.some((code) => code === value);

export class JoinFailure extends Error {
  constructor(readonly problem: JoinProblem) {
    super(problem);
  }
}

/** @throws JoinFailure with the refusal code, or `failed` for a network or server problem. */
export const joinGame = async (name: string, avatar?: AvatarId): Promise<JoinedPlayer> => {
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
    return body as JoinedPlayer;
  }

  const code = typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined;

  throw new JoinFailure(isJoinError(code) ? code : 'failed');
};

/** The player may have been removed or the game reset. False only when the server said so; true also when offline. */
export const playerExists = (playerKey: string): Promise<boolean> =>
  fetch('/api/player/view', { headers: { [PLAYER_KEY_HEADER]: playerKey } })
    .then((res) => res.status !== HTTP_NOT_FOUND)
    .catch(() => true);

/**
 * Asks the server to set the cookie the stream needs (`POST /api/player/session`). `gone`: the server does not know the
 * Player key. `failed`: offline or a server problem; the caller tries again.
 */
export const openSession = (playerKey: string): Promise<'ok' | 'gone' | 'failed'> =>
  fetch('/api/player/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [PLAYER_KEY_HEADER]: playerKey },
  })
    .then(({ ok, status }) => {
      if (ok) {
        return 'ok';
      }

      return status === HTTP_NOT_FOUND ? 'gone' : 'failed';
    })
    .catch(() => 'failed');

/** None when the server cannot be reached (the join then checks the avatar again). */
export const fetchTakenAvatars = (): Promise<AvatarId[]> =>
  fetch('/api/avatars')
    .then((res) => res.json() as Promise<{ taken: AvatarId[] }>)
    .then(({ taken }) => taken)
    .catch(() => []);
