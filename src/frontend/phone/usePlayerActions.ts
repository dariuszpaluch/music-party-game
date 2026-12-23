import { createContext, useContext } from 'react';

import { PLAYER_KEY_HEADER } from '../../shared/game';
import { PLAYER_MOVE_ADDRESSES, type PlayerMoveData, type PlayerMoveName } from '../../shared/moves';
import type { GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { useAction, type Act } from '../shared/useAction';

export type PlayerActions = {
  [Name in PlayerMoveName]: Act<PlayerMoveData<Name>>;
};

const MOVE_NAMES = Object.keys(PLAYER_MOVE_ADDRESSES) as PlayerMoveName[];

/** The Player key of this phone. Null: no player, so nothing here may send a Move. */
export const PlayerKeyContext = createContext<string | null>(null);

/** @throws when no screen above provides the `PlayerKeyContext`. */
export const usePlayerKey = (): string => {
  const playerKey = useContext(PlayerKeyContext);

  if (playerKey === null) {
    throw new Error('A player screen needs a PlayerKeyContext');
  }

  return playerKey;
};

/**
 * The Moves of one screen. Its actions share `sending`: a second tap before the answer gives `busy` and sends nothing.
 * Only `select` never gives `busy` and does not touch `sending`. `problem`: the last refusal.
 */
export const usePlayerActions = (): {
  actions: PlayerActions;
  sending: boolean;
  problem: GameProblem | null;
  clearProblem: () => void;
} => {
  const playerKey = usePlayerKey();
  const move = useAction();
  const post = (name: PlayerMoveName, data?: object): Promise<GameProblem | null> =>
    postAction(`/api${PLAYER_MOVE_ADDRESSES[name]}`, data, {
      [PLAYER_KEY_HEADER]: playerKey,
    });

  const actions = {
    ...Object.fromEntries(MOVE_NAMES.map((name) => [name, (data?: object) => move.run(() => post(name, data))])),
    select: (data) => move.runAlways(() => post('select', data)),
  } as PlayerActions;

  return {
    actions,
    sending: move.sending,
    problem: move.problem,
    clearProblem: move.clear,
  };
};
