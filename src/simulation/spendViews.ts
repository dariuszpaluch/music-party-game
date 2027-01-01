import { Refusal } from '../server/game/refusal';
import { skip, trade } from '../server/game/spend';
import type { GameState } from '../server/game/state';
import { claimSteal } from '../server/game/steal';
import { playingGame } from '../server/game/table';
import { playerView, tvView } from '../server/game/views';
import type { PlayerView } from '../shared/game';
import type { Invariant } from './harness';

export const spendViewCounts = {
  skipAllowed: 0,
  skipForbidden: 0,
  tradeAllowed: 0,
  tradeForbidden: 0,
  stealAllowed: 0,
  stealForbidden: 0,
};

const isRefused = (rule: () => GameState): boolean => {
  try {
    rule();

    return false;
  } catch (error) {
    if (error instanceof Refusal) {
      return true;
    }

    throw error;
  }
};

/**
 * A Skip, Trade or Steal that a player's view allows is not refused, and one it forbids is refused.
 * The TV row of the player says the same as the phone.
 */
export const viewShowsSpends: Invariant = (state, sim) => {
  const nowMs = sim.now();
  const rows = tvView(state, nowMs).players;

  for (const { id } of state.players) {
    const { me } = playerView(state, id, { nowMs }) as PlayerView;
    const row = rows.find((player) => player.id === id);
    const rules = [
      {
        field: 'canSkipSong',
        name: 'skip',
        play: () => skip(playingGame(state), id),
        seen: { allowed: 'skipAllowed', forbidden: 'skipForbidden' },
      },
      {
        field: 'canTrade',
        name: 'trade',
        play: () => trade(playingGame(state), id),
        seen: { allowed: 'tradeAllowed', forbidden: 'tradeForbidden' },
      },
      {
        field: 'canSteal',
        name: 'steal',
        play: () => claimSteal(playingGame(state), id, nowMs),
        seen: { allowed: 'stealAllowed', forbidden: 'stealForbidden' },
      },
    ] as const;

    for (const { field, name, play, seen } of rules) {
      const allowed = me[field];

      if (row?.[field] !== allowed) {
        throw new Error(`${field} of ${id}: the phone says ${allowed}, the TV row says ${row?.[field]}`);
      }

      if (isRefused(play) === allowed) {
        throw new Error(
          `${field} of ${id} is ${allowed} in the view, but the ${name} is ${allowed ? '' : 'not '}refused`,
        );
      }

      spendViewCounts[allowed ? seen.allowed : seen.forbidden] += 1;
    }
  }
};
