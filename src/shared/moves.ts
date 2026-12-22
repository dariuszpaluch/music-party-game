import type { AnswerMode } from './game';

/** A Move that a Phone sends: its name and its data. It never names the player: the server knows the Player key. */
export type PlayerMove =
  | { name: 'select'; position: number }
  | { name: 'confirm'; position: number }
  | { name: 'ask'; knows: boolean }
  | { name: 'answer'; position: number; title: string; artist: string; mode: AnswerMode }
  | { name: 'claimSteal' }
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
  confirmSteal: '/player/steal',
  pass: '/player/steal/pass',
  skip: '/player/skip',
  trade: '/player/trade',
} as const satisfies Record<PlayerMoveName, `/player/${string}`>;
