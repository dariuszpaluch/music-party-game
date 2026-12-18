import { freeAvatars, isAvatarId, type AvatarId } from '../../shared/avatars';
import { NAME_MAX_LENGTH, PLAYER_COLORS, START_TOKENS, type JoinError } from '../../shared/game';
import type { GameState, Player } from './state';
import { drawCard } from './turn';

export type JoinInput = {
  name: string;
  id: string;
  token: string;
  joinedAt: string;
  /** Default true. False for a player the host adds by hand. */
  phone?: boolean;
  /** Without an avatar (a host-added player) the first free one is given. */
  avatar?: string;
};
export type JoinResult = { ok: true; state: GameState; player: Player } | { ok: false; error: JoinError };

const nameKey = (name: string): string =>
  name.toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/\p{M}/gu, '');

const nameError = (state: GameState, name: string): JoinError | undefined => {
  if (!name) {
    return 'name-empty';
  }

  if ([...name].length > NAME_MAX_LENGTH) {
    return 'name-too-long';
  }

  const [first] = name;

  if (first !== first.toLocaleUpperCase('pl')) {
    return 'name-capital';
  }

  const key = nameKey(name);

  if (state.players.some((player) => nameKey(player.name) === key)) {
    return 'name-taken';
  }

  return undefined;
};

const chooseAvatar = (state: GameState, picked: string | undefined): AvatarId | JoinError => {
  const [free] = freeAvatars(state.players);

  if (picked === undefined) {
    return free;
  }

  if (!isAvatarId(picked)) {
    return 'avatar-unknown';
  }

  return state.players.some((player) => player.avatar === picked) ? 'avatar-taken' : picked;
};

/** In a running game the player is a late player: a starting card and the start tokens at once, and a place in the order from the next round. */
export const joinLobby = (
  state: GameState,
  { name, id, token, joinedAt, phone = true, avatar: picked }: JoinInput,
): JoinResult => {
  const trimmed = name.trim();
  const error = nameError(state, trimmed);

  if (error) {
    return { ok: false, error };
  }

  const color = PLAYER_COLORS.find((c) => !state.players.some((player) => player.color === c));

  if (!color) {
    return { ok: false, error: 'lobby-full' };
  }

  const avatar = chooseAvatar(state, picked);

  if (!isAvatarId(avatar)) {
    return { ok: false, error: avatar };
  }

  const player: Player = {
    id,
    name: trimmed,
    color,
    avatar,
    phone,
    token,
    joinedAt,
    tokens: START_TOKENS,
    timeline: [],
    stats: { steals: 0, right: 0 },
  };
  const { table } = state;

  if (!table || state.phase === 'ended') {
    return { ok: true, state: { ...state, players: [...state.players, player], undo: [] }, player };
  }

  const drawn = drawCard(table.deck);

  if (!drawn) {
    return { ok: false, error: 'no-cards' };
  }

  const late: Player = { ...player, timeline: [drawn.card] };

  return {
    ok: true,
    player: late,
    state: {
      ...state,
      players: [...state.players, late],
      undo: [],
      table: { ...table, deck: drawn.deck, pending: [...table.pending, id] },
    },
  };
};

export const findPlayerByToken = (state: GameState, token: string): Player | undefined =>
  state.players.find((player) => player.token === token);
