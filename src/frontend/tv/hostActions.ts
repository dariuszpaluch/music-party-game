import type { AnswerMode, GameSettings, UndoView } from '../../shared/game';
import type { GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';

type TurnAction =
  | { name: 'next' }
  | { name: 'stopAutoAdvance' }
  | { name: 'omitSong' }
  | { name: 'repeatTurn' }
  | { name: 'verdict'; accepted: boolean }
  | { name: 'hostConfirm'; position: number }
  | { name: 'hostAnswer'; position: number; title: string; artist: string; mode: AnswerMode }
  | { name: 'hostClaimSteal'; playerId: string }
  | { name: 'hostConfirmSteal'; playerId: string; position: number }
  | { name: 'hostCloseStealWindow' };

export type SettingsChange = Partial<Pick<GameSettings, 'answerMode' | 'songStart' | 'phoneHost'>> & {
  times?: Partial<GameSettings['times']>;
};

/** An action that names no Turn: the TV can send it outside a game. */
export type NoTurnAction =
  | { name: 'start' }
  | { name: 'target'; target: number }
  | ({ name: 'settings' } & SettingsChange)
  | { name: 'endGame' }
  | { name: 'replaySong' }
  | { name: 'pause' }
  | { name: 'resume' }
  | { name: 'seek' }
  | { name: 'retry' }
  | ({ name: 'undo' } & Pick<UndoView, 'move' | 'depth'>)
  | { name: 'hostTrade'; playerId: string };

export type HostAction = TurnAction | NoTurnAction;

const TURN_ROUTES: Record<TurnAction['name'], string> = {
  next: '/game/next',
  stopAutoAdvance: '/game/stop-auto-advance',
  omitSong: '/game/omit-song',
  repeatTurn: '/game/repeat-turn',
  verdict: '/game/verdict',
  hostConfirm: '/game/host-play/confirm',
  hostAnswer: '/game/host-play/answer',
  hostClaimSteal: '/game/host-play/steal/claim',
  hostConfirmSteal: '/game/host-play/steal',
  hostCloseStealWindow: '/game/host-play/end-steal',
};

const NO_TURN_ROUTES: Record<NoTurnAction['name'], string> = {
  start: '/game/start',
  target: '/game/target',
  settings: '/game/settings',
  endGame: '/game/end-game',
  replaySong: '/game/replay-song',
  pause: '/game/pause',
  resume: '/game/resume',
  seek: '/game/seek',
  retry: '/game/retry',
  undo: '/game/undo',
  hostTrade: '/game/host-play/trade',
};

const isTurnAction = (action: HostAction): action is TurnAction => action.name in TURN_ROUTES;

type SendHostAction = {
  (action: NoTurnAction): Promise<GameProblem | null>;
  /** `turnId`: the Turn the TV shows. The server refuses an action that names an older Turn. */
  (action: HostAction, turnId: string): Promise<GameProblem | null>;
};

/** Where a host action goes: the TV's `/api/host`, or the Phone host's route with its Player key. */
export type HostRoute = { base: string; headers: Record<string, string> };

export const TV_ROUTE: HostRoute = { base: '/api/host', headers: {} };

/**
 * Sends a host action and adds the `turnId` to the actions that name a Turn. Resolves to the refusal code of the
 * server, `failed` when offline, or null when the server took the action.
 */
export const hostActionSender =
  ({ base, headers }: HostRoute): SendHostAction =>
  (action: HostAction, turnId?: string) => {
    if (isTurnAction(action)) {
      const { name, ...body } = action;

      return postAction(`${base}${TURN_ROUTES[name]}`, { ...body, turnId }, headers);
    }

    const { name, ...body } = action;

    return postAction(`${base}${NO_TURN_ROUTES[name]}`, body, headers);
  };

export const sendHostAction = hostActionSender(TV_ROUTE);
