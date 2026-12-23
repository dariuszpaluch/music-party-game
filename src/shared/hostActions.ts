import type { GameSettings, UndoView } from './game';
import type { HostMoveData, HostMoveName } from './moves';

/** Who can send a host action: the TV with the host key, the Phone host with the Player key. */
export type HostSender = 'tv' | 'phoneHost';

/** Where the actions of each sender start, without the `/api` prefix. */
export const HOST_SENDER_PATHS = { tv: '/host', phoneHost: '/player/phone-host' } as const satisfies Record<
  HostSender,
  string
>;

export type HostActionRow = {
  /** Default: `post`. */
  method?: 'post' | 'delete';
  /** Without the path of its sender. An open page keeps the old address after a deploy. */
  address: string;
  /** The server answers 404 to every other sender. */
  senders: readonly HostSender[];
};

/** The Moves of the Host: Undo can take them back. */
export const HOST_MOVE_ACTIONS = {
  next: { address: '/game/next', senders: ['tv', 'phoneHost'] },
  stopAutoAdvance: { address: '/game/stop-auto-advance', senders: ['tv'] },
  verdict: { address: '/game/verdict', senders: ['tv', 'phoneHost'] },
  omitSong: { address: '/game/omit-song', senders: ['tv', 'phoneHost'] },
  repeatTurn: { address: '/game/repeat-turn', senders: ['tv', 'phoneHost'] },
  hostConfirm: { address: '/game/host-play/confirm', senders: ['tv'] },
  hostAnswer: { address: '/game/host-play/answer', senders: ['tv'] },
  hostClaimSteal: { address: '/game/host-play/steal/claim', senders: ['tv'] },
  hostConfirmSteal: { address: '/game/host-play/steal', senders: ['tv'] },
  hostCloseStealWindow: { address: '/game/host-play/end-steal', senders: ['tv'] },
  hostTrade: { address: '/game/host-play/trade', senders: ['tv'] },
} as const satisfies Record<HostMoveName, HostActionRow>;

const GAME_ACTIONS = {
  startGame: { address: '/game/start', senders: ['tv'] },
  endGame: { address: '/game/end-game', senders: ['tv'] },
  pause: { address: '/game/pause', senders: ['tv', 'phoneHost'] },
  resume: { address: '/game/resume', senders: ['tv', 'phoneHost'] },
  undo: { address: '/game/undo', senders: ['tv', 'phoneHost'] },
  seek: { address: '/game/seek', senders: ['tv'] },
  replaySong: { address: '/game/replay-song', senders: ['tv'] },
  retry: { address: '/game/retry', senders: ['tv'] },
  changeTarget: { address: '/game/target', senders: ['tv'] },
  changeSettings: { address: '/game/settings', senders: ['tv', 'phoneHost'] },
} as const satisfies Record<string, HostActionRow>;

const PLAYERS_ACTIONS = {
  addPlayer: { address: '/players', senders: ['tv', 'phoneHost'] },
  removePlayer: { method: 'delete', address: '/players/:playerId', senders: ['tv', 'phoneHost'] },
} as const satisfies Record<string, HostActionRow>;

/** Every host action. The server builds its routes from this table, and the browser its requests and types. */
export const HOST_ACTIONS = { ...HOST_MOVE_ACTIONS, ...GAME_ACTIONS, ...PLAYERS_ACTIONS };

export type HostActionName = keyof typeof HOST_ACTIONS;

/** The names of the actions that the sender may send. */
export type HostActionNameOf<Sender extends HostSender> = {
  [Name in HostActionName]: Sender extends (typeof HOST_ACTIONS)[Name]['senders'][number] ? Name : never;
}[HostActionName];

export type SettingsChange = Partial<Pick<GameSettings, 'answerMode' | 'songStart'>> & {
  times?: Partial<GameSettings['times']>;
};

type NoData = Record<never, never>;

/** What each action sends. Only the TV chooses the Phone host. */
export type HostActionData<Sender extends HostSender> = { [Name in HostMoveName]: HostMoveData<Name> } & {
  startGame: NoData;
  endGame: NoData;
  pause: NoData;
  resume: NoData;
  undo: Pick<UndoView, 'move' | 'depth'>;
  seek: NoData;
  replaySong: NoData;
  retry: NoData;
  changeTarget: { target: number };
  changeSettings: Sender extends 'tv' ? SettingsChange & Partial<Pick<GameSettings, 'phoneHost'>> : SettingsChange;
  addPlayer: { name: string };
  removePlayer: { playerId: string };
};
