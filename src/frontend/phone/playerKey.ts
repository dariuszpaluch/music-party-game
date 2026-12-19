import type { JoinedPlayer } from '../../shared/game';

const PLAYER_KEY_STORAGE = 'music-party-player-key';
const FORMER_PLAYER_KEY_STORAGE = 'music-party-seat';

const parse = (name: string): unknown => JSON.parse(localStorage.getItem(name) ?? 'null');

const joinedPlayerFrom = (saved: unknown, keyName: 'playerKey' | 'token'): JoinedPlayer | undefined => {
  if (typeof saved !== 'object' || saved === null) {
    return undefined;
  }

  const { playerId, [keyName]: playerKey } = saved as Record<string, unknown>;

  return typeof playerId === 'string' && typeof playerKey === 'string' ? { playerId, playerKey } : undefined;
};

/**
 * Saves under the new name only. Undefined forgets the Player key. When storage fails, it reports the error to the
 * global error handlers (the error tracker) and does not throw: the phone keeps the Player key until a reload.
 */
export const savePlayerKey = (joinedPlayer: JoinedPlayer | undefined): void => {
  try {
    localStorage.removeItem(FORMER_PLAYER_KEY_STORAGE);

    if (joinedPlayer) {
      localStorage.setItem(PLAYER_KEY_STORAGE, JSON.stringify(joinedPlayer));
    } else {
      localStorage.removeItem(PLAYER_KEY_STORAGE);
    }
  } catch (error) {
    reportError(error);
  }
};

/**
 * Storage can be blocked (private mode): then the phone has no Player key. A key under the old name moves to the new
 * name. When both names hold a key, the new one wins and the old one is cleared.
 */
export const readPlayerKey = (): JoinedPlayer | undefined => {
  try {
    const saved = joinedPlayerFrom(parse(PLAYER_KEY_STORAGE), 'playerKey');

    if (saved) {
      localStorage.removeItem(FORMER_PLAYER_KEY_STORAGE);

      return saved;
    }

    const former = joinedPlayerFrom(parse(FORMER_PLAYER_KEY_STORAGE), 'token');

    if (former) {
      savePlayerKey(former);
    }

    return former;
  } catch {
    return undefined;
  }
};
