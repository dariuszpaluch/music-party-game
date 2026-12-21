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
  next: '/api/host/game/next',
  stopAutoAdvance: '/api/host/game/stop-auto-advance',
  omitSong: '/api/host/game/omit-song',
  repeatTurn: '/api/host/game/repeat-turn',
  verdict: '/api/host/game/verdict',
  hostConfirm: '/api/host/game/host-play/confirm',
  hostAnswer: '/api/host/game/host-play/answer',
  hostClaimSteal: '/api/host/game/host-play/steal/claim',
  hostConfirmSteal: '/api/host/game/host-play/steal',
  hostCloseStealWindow: '/api/host/game/host-play/end-steal',
};

const NO_TURN_ROUTES: Record<NoTurnAction['name'], string> = {
  start: '/api/host/game/start',
  target: '/api/host/game/target',
  settings: '/api/host/game/settings',
  endGame: '/api/host/game/end-game',
  replaySong: '/api/host/game/replay-song',
  pause: '/api/host/game/pause',
  resume: '/api/host/game/resume',
  seek: '/api/host/game/seek',
  retry: '/api/host/game/retry',
  undo: '/api/host/game/undo',
  hostTrade: '/api/host/game/host-play/trade',
};

const isTurnAction = (action: HostAction): action is TurnAction => action.name in TURN_ROUTES;

type SendHostAction = {
  (action: NoTurnAction): Promise<GameProblem | null>;
  /** `turnId`: the Turn the TV shows. The server refuses an action that names an older Turn. */
  (action: HostAction, turnId: string): Promise<GameProblem | null>;
};

/**
 * Sends a host action and adds the `turnId` to the actions that name a Turn. Resolves to the refusal code of the
 * server, `failed` when offline, or null when the server took the action.
 */
export const sendHostAction: SendHostAction = (action: HostAction, turnId?: string) => {
  if (isTurnAction(action)) {
    const { name, ...body } = action;

    return postAction(TURN_ROUTES[name], { ...body, turnId });
  }

  const { name, ...body } = action;

  return postAction(NO_TURN_ROUTES[name], body);
};
