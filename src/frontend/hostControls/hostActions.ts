import { GAME_ERRORS, JOIN_ERRORS, type GameSettings, type UndoView } from '../../shared/game';
import { HOST_MOVE_ADDRESSES, type HostMove, type PhoneHostMove } from '../../shared/moves';
import type { GameProblem, JoinProblem } from '../shared/i18n';
import { jsonPost, postAction, sendRequest } from '../shared/postAction';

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
/** The host actions that the server takes from the Phone host. The TV can send them all too. */
export type PhoneHostAction =
  | Extract<HostAction, { name: PhoneHostMove['name'] | 'pause' | 'resume' | 'undo' }>
  | ({ name: 'settings' } & Omit<SettingsChange, 'phoneHost'>);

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

const withTurn = (action: TurnAction, turnId: string | undefined): HostMove => {
  if (turnId === undefined) {
    throw new Error(`the Move ${action.name} needs the id of its Turn`);
  }

  return { ...action, turnId };
};

type SendHostAction<Action extends HostAction> = {
  (action: Extract<Action, NoTurnAction>): Promise<GameProblem | null>;
  /** `turnId`: the Turn the screen shows. The server refuses an action that names an older Turn. */
  (action: Action, turnId: string): Promise<GameProblem | null>;
};

type HostRoute = { base: string; headers: Record<string, string> };

/**
 * Every method resolves to the refusal code of the server, `failed` when offline, or null when the server took it.
 * `send` adds the `turnId` to the actions that name a Turn.
 */
export type HostSender<Action extends HostAction> = {
  send: SendHostAction<Action>;
  addPlayer: (name: string) => Promise<JoinProblem | null>;
  removePlayer: (playerId: string) => Promise<GameProblem | null>;
};

export const createHostSender = <Action extends HostAction>({ base, headers }: HostRoute): HostSender<Action> => ({
  send: (action: HostAction, turnId?: string) => {
    const sent: HostMove | NoTurnAction = isTurnAction(action) ? withTurn(action, turnId) : action;
    const { name, ...body } = sent;

    return postAction(`${base}${ADDRESSES[name]}`, body, { headers });
  },
  addPlayer: (name) => sendRequest(`${base}/players`, jsonPost({ name }, headers), JOIN_ERRORS),
  removePlayer: (playerId) =>
    sendRequest(`${base}/players/${encodeURIComponent(playerId)}`, { method: 'DELETE', headers }, GAME_ERRORS),
});
