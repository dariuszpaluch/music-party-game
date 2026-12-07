// Game types and rules that both the server and the browser read.

/** Phases of a game. Later tickets add `playing` and `ended`. */
export const PHASES = ['lobby'] as const;
export type Phase = (typeof PHASES)[number];

/** One colour per player, in join order. The first six come from the design; the length is the player limit. */
export const PLAYER_COLORS = [
  '#5CC8FF',
  '#FF9F43',
  '#B8F15A',
  '#3DDBB0',
  '#E8C9A0',
  '#B79CFF',
  '#FF7A6B',
  '#7C8CFF',
  '#FFB3D9',
  '#9AA4B8',
] as const;

export const NAME_MAX_LENGTH = 16;

/** Why the server refused a join. The phone shows the text of the code in its language. */
export const JOIN_ERRORS = ['name-empty', 'name-too-long', 'name-taken', 'lobby-full'] as const;
export type JoinError = (typeof JOIN_ERRORS)[number];

/** A player as every screen may see it: never the seat token. */
export type PublicPlayer = { id: string; name: string; color: string };

/** What the host screen gets on its stream. */
export type HostView = { phase: Phase; players: PublicPlayer[] };

/** What one phone gets on its stream: the game plus its own seat. */
export type PlayerView = { phase: Phase; me: PublicPlayer; players: PublicPlayer[] };

/** Answer of `POST /api/join`: the seat the phone keeps in localStorage. */
export type Seat = { playerId: string; token: string };

/** Answer of `GET /api/host/join`: where the phones join. */
export type JoinLink = { url: string; qrSvg: string };

/** Name of the SSE event that carries a fresh view. */
export const VIEW_EVENT = 'view';
