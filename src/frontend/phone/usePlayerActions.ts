import { createContext, useContext } from 'react';

import { PLAYER_KEY_HEADER } from '../../shared/game';
import { PLAYER_MOVE_ADDRESSES, type PlayerMove, type PlayerMoveData, type PlayerMoveName } from '../../shared/moves';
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

/** Resolves to the refusal code of the server, `failed` when offline or aborted, or null when the server took the Move. */
export const sendMove = (
  playerKey: string,
  { name, ...data }: PlayerMove,
  signal?: AbortSignal,
): Promise<GameProblem | null> =>
  postAction(`/api${PLAYER_MOVE_ADDRESSES[name]}`, data, { headers: { [PLAYER_KEY_HEADER]: playerKey }, signal });

/**
 * The Moves of one screen. Its actions share `sending`: a second tap before the answer gives `busy` and sends nothing.
 * `problem`: the last refusal. The taps on the Positions go through `useSelection`.
 */
export const usePlayerActions = (): {
  actions: PlayerActions;
  sending: boolean;
  problem: GameProblem | null;
  clearProblem: () => void;
} => {
  const playerKey = usePlayerKey();
  const move = useAction();
  const actions = Object.fromEntries(
    MOVE_NAMES.map((name) => [
      name,
      (data?: object) => move.run(() => sendMove(playerKey, { name, ...data } as PlayerMove)),
    ]),
  ) as PlayerActions;

  return {
    actions,
    sending: move.sending,
    problem: move.problem,
    clearProblem: move.clear,
  };
};
