import type { AnswerMode } from './game';

/** A Move that a Phone sends: its name and its data. It never names the player: the server knows the Player key. */
export type PlayerMove =
  | { name: 'select'; position: number }
  | { name: 'confirm'; position: number }
  | { name: 'ask'; knows: boolean }
  | { name: 'answer'; position: number; title: string; artist: string; mode: AnswerMode }
  | { name: 'claimSteal' }
  | { name: 'selectSteal'; position: number }
  | { name: 'confirmSteal'; position: number }
  | { name: 'pass' }
  | { name: 'skip' }
  | { name: 'trade' };

export type PlayerMoveName = PlayerMove['name'];
export type PlayerMoveData<N extends PlayerMoveName> = Omit<Extract<PlayerMove, { name: N }>, 'name'>;

/** The POST address of each Move, without the `/api` prefix. An open phone page keeps the old address after a deploy. */
export const PLAYER_MOVE_ADDRESSES = {
  select: '/player/select',
  confirm: '/player/confirm',
  ask: '/player/ask',
  answer: '/player/answer',
  claimSteal: '/player/steal/claim',
  selectSteal: '/player/steal/select',
  confirmSteal: '/player/steal',
  pass: '/player/steal/pass',
  skip: '/player/skip',
  trade: '/player/trade',
} as const satisfies Record<PlayerMoveName, `/player/${string}`>;

/** A Move that the Host sends. `turnId` names the Turn the host saw; `next` without it acts on the current Turn. */
export type HostMove =
  | { name: 'next'; turnId?: string }
  | { name: 'stopAutoAdvance'; turnId: string }
  | { name: 'verdict'; turnId: string; accepted: boolean }
  | { name: 'omitSong'; turnId: string }
  | { name: 'repeatTurn'; turnId: string }
  | { name: 'hostConfirm'; turnId: string; position: number }
  | { name: 'hostAnswer'; turnId: string; position: number; title: string; artist: string; mode: AnswerMode }
  | { name: 'hostClaimSteal'; turnId: string; playerId: string }
  | { name: 'hostConfirmSteal'; turnId: string; playerId: string; position: number }
  | { name: 'hostCloseStealWindow'; turnId: string }
  | { name: 'hostTrade'; playerId: string };

export type HostMoveName = HostMove['name'];
export type HostMoveData<N extends HostMoveName> = Omit<Extract<HostMove, { name: N }>, 'name'>;

/** The POST address of each Move, without the prefix of its sender: `/api/host` or `/api/player/phone-host`. */
export const HOST_MOVE_ADDRESSES = {
  next: '/game/next',
  stopAutoAdvance: '/game/stop-auto-advance',
  verdict: '/game/verdict',
  omitSong: '/game/omit-song',
  repeatTurn: '/game/repeat-turn',
  hostConfirm: '/game/host-play/confirm',
  hostAnswer: '/game/host-play/answer',
  hostClaimSteal: '/game/host-play/steal/claim',
  hostConfirmSteal: '/game/host-play/steal',
  hostCloseStealWindow: '/game/host-play/end-steal',
  hostTrade: '/game/host-play/trade',
} as const satisfies Record<HostMoveName, `/game/${string}`>;

/** The only Moves of the Host that the Phone host may send. The server refuses every other one (404). */
export const PHONE_HOST_MOVES = ['next', 'verdict', 'omitSong', 'repeatTurn'] as const satisfies HostMoveName[];
export type PhoneHostMove = Extract<HostMove, { name: (typeof PHONE_HOST_MOVES)[number] }>;
