import { randomUUID } from 'crypto';
import { z } from 'zod';

import { AVATARS, isAvatarId } from '../../shared/avatars';
import {
  ANSWER_MODES,
  ASK_STEPS,
  VERDICTS,
  CLOCKS,
  DEFAULT_SETTINGS,
  DEFAULT_TARGET,
  OLD_PLAYER_COLORS,
  OUTCOMES,
  PHASES,
  PLAYER_COLORS,
  START_TOKENS,
  SONG_START_MAX_S,
  CLOCK_MAX_S,
  CLOCK_MIN_S,
  TURN_STEPS,
  MOVES,
  type GameSettings,
} from '../../shared/game';
import { MUSIC_PROBLEMS } from '../../shared/music';
import { positionsOf } from '../../shared/positions';
import { deadlineSchema } from './deadline';

export const cardSchema = z.object({
  spotifyId: z.string(),
  title: z.string(),
  artist: z.string(),
  year: z.number().int(),
  /** Some of the text or the year came from Spotify: the log shows the Spotify id only. */
  spotify: z.boolean().optional(),
});
export type Card = z.infer<typeof cardSchema>;

export const playerSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  avatar: z.enum(AVATARS),
  /** The phone sends it to get the same player back. */
  playerKey: z.string(),
  joinedAt: z.string(),
  phone: z.boolean().default(true),
  tokens: z.number().int().default(START_TOKENS),
  /** Sorted by year. */
  timeline: z.array(cardSchema).default([]),
  stats: z
    .object({ steals: z.number().int().default(0), right: z.number().int().default(0) })
    .default({ steals: 0, right: 0 }),
});
export type Player = z.infer<typeof playerSchema>;

function withVerdict(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || !('correct' in raw) || 'verdict' in raw) {
    return raw;
  }

  const { correct, ...rest } = raw;

  return { ...rest, verdict: correct ? 'given' : 'none' };
}

/** Never in a view before the reveal. `verdict` is the token decision: verdict `pending` until the host sets `given` or `none`. `tokenGranted` is false at the cap. */
export const answerSchema = z.preprocess(
  withVerdict,
  z.object({
    title: z.string(),
    artist: z.string(),
    mode: z.enum(ANSWER_MODES).default('type'),
    verdict: z.enum(VERDICTS),
    tokenGranted: z.boolean(),
  }),
);
export type StoredAnswer = z.infer<typeof answerSchema>;

/** Frozen while paused. */
export const clockSchema = deadlineSchema.extend({ name: z.enum(CLOCKS) });
export type Clock = z.infer<typeof clockSchema>;

export const turnSchema = z.object({
  /** Random, never a hash of the Spotify id: the TV gets it before the reveal. */
  id: z.string().default(() => randomUUID()),
  playerId: z.string(),
  card: cardSchema,
  step: z.enum(TURN_STEPS),
  position: z.number().int().nullable(),
  selection: z.number().int().nullable().default(null),
  outcome: z.enum(OUTCOMES).nullable(),
  cover: z.string().nullable(),
  problem: z.enum(MUSIC_PROBLEMS).nullable(),
  /** In ms; null when the speaker did not report it. */
  durationMs: z.number().nullable().default(null),
  /** Null before the Answer and when there was none. */
  answer: answerSchema.nullable().default(null),
  steals: z.array(z.object({ playerId: z.string(), position: z.number().int() })).default([]),
  /** Null outside the stealing step. Frozen while paused and while the thief selects. */
  stealWindow: deadlineSchema.nullable().default(null),
  /**
   * The one thief of the window. `selecting`: the thiefSelection clock runs and the steal window is frozen. `selection`:
   * the last tapped Position, null before the first tap and when the thief is done.
   */
  thief: z
    .object({ playerId: z.string(), selecting: z.boolean(), selection: z.number().int().nullable().default(null) })
    .nullable()
    .default(null),
  passed: z.array(z.string()).default([]),
  stolenBy: z.string().nullable().default(null),
  autoAdvanceStopped: z.boolean().default(false),
  ask: z.enum(ASK_STEPS).nullable().default(null),
  clock: clockSchema.nullable().default(null),
});
export type Turn = z.infer<typeof turnSchema>;

export const tableSchema = z.object({
  paused: z.boolean().default(false),
  turnSkip: z.array(z.string()).default([]),
  collections: z.array(z.string()),
  deck: z.array(cardSchema),
  upcoming: z.array(z.string()).default([]),
  droppedCards: z.array(cardSchema),
  order: z.array(z.string()),
  turnIndex: z.number().int(),
  round: z.number().int(),
  target: z.number().int().default(DEFAULT_TARGET),
  turn: turnSchema,
  tieBreak: z.array(z.string()).nullable().default(null),
  lastTrade: z.object({ id: z.number().int(), playerId: z.string(), card: cardSchema }).nullable().default(null),
});
export type Table = z.infer<typeof tableSchema>;

export const standingSchema = z.object({ playerId: z.string(), place: z.number().int() });

/** The game just before a move. The deck is not copied: `drawn` holds the cards the move took from its top. */
export const undoEntrySchema = z.object({
  move: z.enum(MOVES),
  /** Null for the host's moves. */
  player: z.string().nullable(),
  snapshot: z.object({
    phase: z.enum(PHASES),
    players: z.array(playerSchema),
    table: tableSchema.nullable(),
    result: z.array(standingSchema).nullable(),
  }),
  drawn: z.array(cardSchema),
});
export type UndoEntry = z.infer<typeof undoEntrySchema>;

/** In seconds. */
export const clockSettingSchema = z.number().int().min(CLOCK_MIN_S).max(CLOCK_MAX_S);
const { times, answerMode, songStart, phoneHost } = DEFAULT_SETTINGS;
/** In seconds. */
export const songStartSchema = z.number().int().min(0).max(SONG_START_MAX_S);

export const settingsSchema = z.object({
  times: z
    .object({
      selection: clockSettingSchema.default(times.selection),
      answerVoice: clockSettingSchema.default(times.answerVoice),
      answerType: clockSettingSchema.default(times.answerType),
      steal: clockSettingSchema.default(times.steal),
      thiefSelection: clockSettingSchema.default(times.thiefSelection),
      autoAdvance: clockSettingSchema.default(times.autoAdvance),
    })
    .default(times),
  answerMode: z.enum(ANSWER_MODES).default(answerMode),
  songStart: songStartSchema.default(songStart),
  phoneHost: z.string().nullable().default(phoneHost),
}) satisfies z.ZodType<GameSettings>;

const newPlayerColor = (color: string): string => {
  const index = OLD_PLAYER_COLORS.findIndex((old) => old.toLowerCase() === color.toLowerCase());

  return index === -1 ? color : PLAYER_COLORS[index];
};

const mapPlayers = (raw: unknown, fn: (player: object) => unknown): unknown => {
  if (typeof raw !== 'object' || raw === null) {
    return raw;
  }

  const each = (players: unknown): unknown =>
    Array.isArray(players) ? players.map((p: unknown) => (typeof p === 'object' && p !== null ? fn(p) : p)) : players;
  const undo =
    'undo' in raw && Array.isArray(raw.undo)
      ? raw.undo.map((step: unknown) =>
          typeof step === 'object' &&
          step !== null &&
          'snapshot' in step &&
          typeof step.snapshot === 'object' &&
          step.snapshot !== null &&
          'players' in step.snapshot
            ? { ...step, snapshot: { ...step.snapshot, players: each(step.snapshot.players) } }
            : step,
        )
      : undefined;

  return { ...raw, ...('players' in raw ? { players: each(raw.players) } : {}), ...(undo ? { undo } : {}) };
};

const withNewColors = (raw: unknown): unknown =>
  mapPlayers(raw, (p) => ('color' in p && typeof p.color === 'string' ? { ...p, color: newPlayerColor(p.color) } : p));

const withAvatars = (raw: unknown): unknown => {
  if (typeof raw !== 'object' || raw === null || !('players' in raw) || !Array.isArray(raw.players)) {
    return raw;
  }

  const players = raw.players as { avatar?: unknown }[];

  if (players.every((player) => isAvatarId(player.avatar))) {
    return raw;
  }

  const taken = new Set(players.map((player) => player.avatar));
  const free = AVATARS.filter((id) => !taken.has(id));
  const given = players.map((player) => (isAvatarId(player.avatar) ? player : { ...player, avatar: free.shift() }));

  return { ...raw, players: given, undo: [] };
};

const withoutSelectionOffPositions = <Game extends { players: Player[]; table: Table | null }>(game: Game): Game => {
  const { players, table } = game;

  if (!table || table.turn.selection === null || table.turn.position !== null) {
    return game;
  }

  const { playerId, selection } = table.turn;
  const timeline = players.find(({ id }) => id === playerId)?.timeline ?? [];

  return positionsOf(timeline).includes(selection)
    ? game
    : { ...game, table: { ...table, turn: { ...table.turn, selection: null } } };
};

/** `table` is set while the phase is `playing` and stays for the end screen. */
export const gameSchema = z.preprocess(
  (raw) => withAvatars(withNewColors(raw)),
  z
    .object({
      phase: z.enum(PHASES),
      players: z.array(playerSchema),
      removed: z.array(z.object({ id: z.string(), playerKey: z.string() })).default([]),
      table: tableSchema.nullable().default(null),
      target: z.number().int().default(DEFAULT_TARGET),
      settings: settingsSchema.default(DEFAULT_SETTINGS),
      result: z.array(standingSchema).nullable().default(null),
      undo: z.array(undoEntrySchema).default([]),
    })
    .transform((game) => ({
      ...withoutSelectionOffPositions(game),
      undo: game.undo.map((entry) => ({ ...entry, snapshot: withoutSelectionOffPositions(entry.snapshot) })),
    })),
);
export type GameState = z.infer<typeof gameSchema>;

export const newGame = (): GameState => ({
  phase: 'lobby',
  players: [],
  removed: [],
  table: null,
  target: DEFAULT_TARGET,
  settings: DEFAULT_SETTINGS,
  result: null,
  undo: [],
});
