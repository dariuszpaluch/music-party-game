import type { GameSettings, UndoView } from '../../shared/game';
import { HOST_MOVE_ADDRESSES, type HostMove, type PhoneHostMove } from '../../shared/moves';
import type { GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';

/** A Move as a screen names it. The sender adds the `turnId`. */
type WithoutTurn<M> = M extends HostMove ? Omit<M, 'turnId'> : never;
type TradeMove = Extract<HostMove, { name: 'hostTrade' }>;
type TurnAction = WithoutTurn<Exclude<HostMove, TradeMove>>;

export type SettingsChange = Partial<Pick<GameSettings, 'answerMode' | 'songStart' | 'phoneHost'>> & {
  times?: Partial<GameSettings['times']>;
};

/** A host action that is not a Move. It names no Turn: the TV can send it outside a game. */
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
  | ({ name: 'undo' } & Pick<UndoView, 'move' | 'depth'>);

export type HostAction = TurnAction | TradeMove | NoTurnAction;
/** The host actions of the Host sheet: of the Moves, only those that the Phone host may send. */
export type PhoneHostAction = Extract<HostAction, { name: PhoneHostMove['name'] }> | NoTurnAction;

const ADDRESSES: Record<HostAction['name'], string> = {
  ...HOST_MOVE_ADDRESSES,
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
};

const isTurnAction = (action: HostAction): action is TurnAction =>
  action.name in HOST_MOVE_ADDRESSES && action.name !== 'hostTrade';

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
    const sent: HostMove | NoTurnAction = isTurnAction(action) ? { ...action, turnId: turnId as string } : action;
    const { name, ...body } = sent;

    return postAction(`${base}${ADDRESSES[name]}`, body, headers);
  };

export const sendHostAction = hostActionSender(TV_ROUTE);
