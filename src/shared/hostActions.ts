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
  method?: 'get' | 'post' | 'delete';
  /** Without the path of its sender. An open page keeps the old address after a deploy. */
  address: string;
  /** The server answers 404 to every other sender. */
  senders: readonly HostSender[];
  /** During a Pause the server refuses every action that does not work then. */
  canRunInPause: boolean;
};

/** The Moves of the Host: Undo can take them back. */
export const HOST_MOVE_ACTIONS = {
  next: { address: '/game/next', senders: ['tv', 'phoneHost'], canRunInPause: false },
  stopAutoAdvance: { address: '/game/stop-auto-advance', senders: ['tv'], canRunInPause: true },
  verdict: { address: '/game/verdict', senders: ['tv', 'phoneHost'], canRunInPause: true },
  omitSong: { address: '/game/omit-song', senders: ['tv', 'phoneHost'], canRunInPause: false },
  hostConfirm: { address: '/game/host-play/confirm', senders: ['tv'], canRunInPause: false },
  hostAnswer: { address: '/game/host-play/answer', senders: ['tv'], canRunInPause: false },
  hostClaimSteal: { address: '/game/host-play/steal/claim', senders: ['tv'], canRunInPause: false },
  hostConfirmSteal: { address: '/game/host-play/steal', senders: ['tv'], canRunInPause: false },
  hostCloseStealWindow: { address: '/game/host-play/end-steal', senders: ['tv'], canRunInPause: false },
  hostTrade: { address: '/game/host-play/trade', senders: ['tv'], canRunInPause: false },
} as const satisfies Record<HostMoveName, HostActionRow>;

const GAME_ACTIONS = {
  startIntro: { address: '/game/start-intro', senders: ['tv', 'phoneHost'], canRunInPause: false },
  stopIntro: { address: '/game/stop-intro', senders: ['tv', 'phoneHost'], canRunInPause: false },
  startGame: { address: '/game/start', senders: ['tv', 'phoneHost'], canRunInPause: false },
  endGame: { address: '/game/end-game', senders: ['tv', 'phoneHost'], canRunInPause: true },
  pause: { address: '/game/pause', senders: ['tv', 'phoneHost'], canRunInPause: true },
  resume: { address: '/game/resume', senders: ['tv', 'phoneHost'], canRunInPause: true },
  undo: { address: '/game/undo', senders: ['tv', 'phoneHost'], canRunInPause: false },
  seek: { address: '/game/seek', senders: ['tv'], canRunInPause: false },
  replaySong: { address: '/game/replay-song', senders: ['tv'], canRunInPause: false },
  retry: { address: '/game/retry', senders: ['tv'], canRunInPause: false },
  changeTarget: { address: '/game/target', senders: ['tv', 'phoneHost'], canRunInPause: false },
  changeSettings: { address: '/game/settings', senders: ['tv', 'phoneHost'], canRunInPause: true },
} as const satisfies Record<string, HostActionRow>;

const PLAYERS_ACTIONS = {
  addPlayer: { address: '/players', senders: ['tv', 'phoneHost'], canRunInPause: true },
  removePlayer: { method: 'delete', address: '/players/:playerId', senders: ['tv', 'phoneHost'], canRunInPause: true },
} as const satisfies Record<string, HostActionRow>;

/** They change the game, which comes back in the view. */
export const GAME_HOST_ACTIONS = { ...HOST_MOVE_ACTIONS, ...GAME_ACTIONS, ...PLAYERS_ACTIONS };

/** They read and change what the view does not hold (`HostDataVersions`). Each one answers with the data of now. */
export const HOST_DATA_ACTIONS = {
  readMusic: { method: 'get', address: '/music', senders: ['tv', 'phoneHost'], canRunInPause: true },
  pickSpeaker: { address: '/music/speaker', senders: ['tv', 'phoneHost'], canRunInPause: true },
  setRevealVolume: { address: '/music/reveal-volume', senders: ['tv', 'phoneHost'], canRunInPause: true },
  setQuietVolume: { address: '/music/quiet-volume', senders: ['tv', 'phoneHost'], canRunInPause: true },
  readCollections: { method: 'get', address: '/collections', senders: ['tv', 'phoneHost'], canRunInPause: true },
  chooseCollections: { address: '/collections', senders: ['tv', 'phoneHost'], canRunInPause: true },
} as const satisfies Record<string, HostActionRow>;

/** Every host action. The server builds its routes from this table, and the browser its requests and types. */
export const HOST_ACTIONS = { ...GAME_HOST_ACTIONS, ...HOST_DATA_ACTIONS };

export type HostActionName = keyof typeof HOST_ACTIONS;

export type GameHostActionName = keyof typeof GAME_HOST_ACTIONS;

export type GameHostActionNameOf<Sender extends HostSender> = {
  [Name in GameHostActionName]: Sender extends (typeof GAME_HOST_ACTIONS)[Name]['senders'][number] ? Name : never;
}[GameHostActionName];

export type SettingsChange = Partial<Pick<GameSettings, 'answerMode' | 'songStart'>> & {
  times?: Partial<GameSettings['times']>;
};

type NoData = Record<never, never>;

/** What each `GAME_HOST_ACTIONS` action sends. Only the TV chooses the Phone host. */
export type HostActionData<Sender extends HostSender> = { [Name in HostMoveName]: HostMoveData<Name> } & {
  startIntro: NoData;
  stopIntro: { introId: string };
  /** Ends this Intro and starts the game. */
  startGame: { introId: string };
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
