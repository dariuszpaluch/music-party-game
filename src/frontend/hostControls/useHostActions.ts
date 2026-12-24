import { useCallback } from 'react';

import { GAME_ERRORS, JOIN_ERRORS, PLAYER_KEY_HEADER } from '../../shared/game';
import {
  HOST_ACTIONS,
  HOST_MOVE_ACTIONS,
  HOST_SENDER_PATHS,
  type HostActionData,
  type HostActionName,
  type HostActionNameOf,
  type HostActionRow,
  type HostSender,
} from '../../shared/hostActions';
import type { GameProblem, JoinProblem } from '../shared/i18n';
import { jsonPost, postAction, sendRequest } from '../shared/postAction';
import { useAction, type Act } from '../shared/useAction';
import { useHostControls, type HostControls, type HostedGame, type TvControls } from './hostControls';

export type HostActions<Sender extends HostSender> = {
  [Name in HostActionNameOf<Sender>]: Act<Omit<HostActionData<Sender>[Name], 'turnId'>>;
};

/**
 * The host actions of one screen or window. `can`: false while a Pause, a table with nobody left or a Deck with no Card
 * blocks the action, and for a Move of the Host when no game runs. Then its button is locked and stays in its place.
 * `can` does not check the step of the Turn: the screen has no button in a wrong step. The buttons share `sending`: a
 * second click before the answer gives `busy` and sends nothing. Only `changeSettings` and `changeTarget` never give
 * `busy`. The Verdict does not wait for the other actions: `isJudging` is its own `sending`, and `next` must wait for it.
 * `problem`: the last refusal; the refusal of the Verdict comes first, because the player got no Token.
 * `joinProblem`: the last refusal of `addPlayer`.
 */
export type HostActionGroup<Sender extends HostSender> = {
  actions: HostActions<Sender>;
  can: Record<HostActionNameOf<Sender>, boolean>;
  sending: boolean;
  isJudging: boolean;
  problem: GameProblem | null;
  joinProblem: JoinProblem | null;
  clearProblem: () => void;
};

const ACTION_NAMES = Object.keys(HOST_ACTIONS) as HostActionName[];

const turnIdFieldOf = (name: HostActionName, game: HostedGame | null): { turnId?: string } => {
  if (!(name in HOST_MOVE_ACTIONS) || name === 'hostTrade') {
    return {};
  }

  if (!game) {
    throw new Error(`the Move ${name} needs a running game`);
  }

  return { turnId: game.turnId };
};

const isPossibleNow = (name: HostActionName, game: HostedGame | null): boolean => {
  if (!game) {
    return !(name in HOST_MOVE_ACTIONS);
  }

  if (game.paused && !HOST_ACTIONS[name].canRunInPause) {
    return false;
  }

  switch (name) {
    case 'next':
      return game.next.kind !== 'nobody';
    case 'retry':
    case 'replaySong':
    case 'seek':
      return !game.isNobodyLeft;
    case 'omitSong':
    case 'repeatTurn':
      return game.canChangeSong;
    default:
      return true;
  }
};

type UseHostActionsFor = {
  (controls: TvControls): HostActionGroup<'tv'>;
  (controls: HostControls): HostActionGroup<'phoneHost'>;
};

/** For `useHostActions` and `useTvHostActions`: only the controls of the TV give the actions of the TV. */
export const useHostActionsFor: UseHostActionsFor = (controls: HostControls): HostActionGroup<'tv'> => {
  const gameAction = useAction();
  const verdictAction = useAction();
  const joinAction = useAction<JoinProblem>();
  const { clear: clearGameProblem } = gameAction;
  const { clear: clearVerdictProblem } = verdictAction;
  const clearProblem = useCallback((): void => {
    clearGameProblem();
    clearVerdictProblem();
  }, [clearGameProblem, clearVerdictProblem]);
  const headers: Record<string, string> =
    controls.sender === 'phoneHost' ? { [PLAYER_KEY_HEADER]: controls.playerKey } : {};
  const urlOf = (address: string): string => `/api${HOST_SENDER_PATHS[controls.sender]}${address}`;

  const send = (name: HostActionName, data: Record<string, unknown> = {}): Promise<GameProblem | null> => {
    const { method, address }: HostActionRow = HOST_ACTIONS[name];
    const url = urlOf(address.replace(/:(\w+)/g, (_, field: string) => encodeURIComponent(String(data[field]))));

    return method === 'delete'
      ? sendRequest(url, { method: 'DELETE', headers }, GAME_ERRORS)
      : postAction(url, { ...data, ...turnIdFieldOf(name, controls.game) }, { headers });
  };

  const actions = {
    ...Object.fromEntries(
      ACTION_NAMES.map((name) => [
        name,
        (data?: Record<string, unknown>) =>
          gameAction.run(() => {
            clearVerdictProblem();

            return send(name, data);
          }),
      ]),
    ),
    verdict: (data) => {
      clearGameProblem();

      return verdictAction.run(() => send('verdict', data));
    },
    changeSettings: (data) => gameAction.runAlways(() => send('changeSettings', data)),
    changeTarget: (data) => gameAction.runAlways(() => send('changeTarget', data)),
    addPlayer: (data) =>
      joinAction.run(() => sendRequest(urlOf(HOST_ACTIONS.addPlayer.address), jsonPost(data, headers), JOIN_ERRORS)),
  } as HostActions<'tv'>;

  const can = Object.fromEntries(ACTION_NAMES.map((name) => [name, isPossibleNow(name, controls.game)])) as Record<
    HostActionName,
    boolean
  >;

  return {
    actions,
    can,
    sending: gameAction.sending || joinAction.sending,
    isJudging: verdictAction.sending,
    problem: verdictAction.problem ?? gameAction.problem,
    joinProblem: joinAction.problem,
    clearProblem,
  };
};

/** The host actions that both the TV and the Phone host may send. The TV has more: `useTvHostActions`. */
export const useHostActions = (): HostActionGroup<'phoneHost'> => useHostActionsFor(useHostControls());
