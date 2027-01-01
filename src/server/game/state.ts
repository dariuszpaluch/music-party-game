import { z } from 'zod';

import { AVATARS } from '../../shared/avatars';
import type { SongSources } from '../../shared/collections';
import {
  ANSWERED_OUTCOMES,
  ANSWER_MODES,
  ASK_STEPS,
  VERDICTS,
  DEFAULT_SETTINGS,
  DEFAULT_TARGET,
  PHASES,
  PLACING_CLOCKS,
  REVEALED_CLOCKS,
  SONG_START_MAX_S,
  CLOCK_MAX_S,
  CLOCK_MIN_S,
  STEALING_CLOCKS,
  UNANSWERED_OUTCOMES,
  MOVES,
  type ClockName,
  type GameSettings,
} from '../../shared/game';
import { MUSIC_PROBLEMS } from '../../shared/music';
import { positionsOf } from '../../shared/positions';
import { deadlineSchema } from './deadline';

export const cardSchema = z.object({
  songId: z.string(),
  /** Never in a view: the path can hold the title. */
  sources: z.object({
    file: z.string().optional(),
    spotifyId: z.string().optional(),
  }) satisfies z.ZodType<SongSources>,
  title: z.string(),
  artist: z.string(),
  year: z.number().int(),
  /** Some of the text or the year came from Spotify: the log shows the Song id only. */
  spotify: z.boolean().optional(),
  /** The year came from the tags of the Song file: the Song list says so. */
  isYearFromTags: z.boolean().optional(),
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
  phone: z.boolean(),
  tokens: z.number().int(),
  /** Sorted by year. */
  timeline: z.array(cardSchema),
  stats: z.object({ steals: z.number().int(), right: z.number().int() }),
});
export type Player = z.infer<typeof playerSchema>;

/** Never in a view before the reveal. `verdict` is the token decision: verdict `pending` until the host sets `given` or `none`. `tokenGranted` is false at the cap. */
export const answerSchema = z.object({
  title: z.string(),
  artist: z.string(),
  mode: z.enum(ANSWER_MODES),
  verdict: z.enum(VERDICTS),
  tokenGranted: z.boolean(),
});
export type StoredAnswer = z.infer<typeof answerSchema>;

const clockSchemaOf = <const Names extends readonly ClockName[]>(names: Names) =>
  deadlineSchema.and(z.object({ name: z.enum(names) })).nullable();

const everyStep = {
  /** Random, never a hash of the Song id: the TV gets it before the reveal. */
  id: z.string(),
  playerId: z.string(),
  card: cardSchema,
  problem: z.enum(MUSIC_PROBLEMS).nullable(),
  /** In ms; null when the speaker did not report it. */
  durationMs: z.number().nullable(),
};

const afterAnswer = {
  position: z.number().int(),
  ask: z.enum(ASK_STEPS).nullable(),
  answer: answerSchema,
  steals: z.array(z.object({ playerId: z.string(), position: z.number().int() })),
};

const placingTurnSchema = z.object({
  ...everyStep,
  step: z.literal('placing'),
  /** The Confirmed selection. */
  position: z.number().int().nullable(),
  selection: z.number().int().nullable(),
  ask: z.enum(ASK_STEPS).nullable(),
  /** Set only between the Answer and its Follow-on rule, which starts the next step. */
  answer: answerSchema.nullable(),
  clock: clockSchemaOf(PLACING_CLOCKS),
});

const stealingTurnSchema = z.object({
  ...everyStep,
  ...afterAnswer,
  step: z.literal('stealing'),
  /** Frozen while paused and while the thief selects. */
  stealWindow: deadlineSchema,
  /**
   * The one thief of the window. `selecting`: the thiefSelection clock runs and the steal window is frozen. `selection`:
   * the last tapped Position, null before the first tap and when the thief is done.
   */
  thief: z
    .object({ playerId: z.string(), selecting: z.boolean(), selection: z.number().int().nullable().default(null) })
    .nullable(),
  /**
   * The players who passed. In a Tie-break, a game saved by an older version can also have the players outside it here:
   * `playerStealRefusal` counts them as passed in both cases.
   */
  passed: z.array(z.string()),
  clock: clockSchemaOf(STEALING_CLOCKS),
});

const everyReveal = {
  ...everyStep,
  step: z.literal('revealed'),
  cover: z.string().nullable(),
  autoAdvanceStopped: z.boolean(),
  clock: clockSchemaOf(REVEALED_CLOCKS),
};

const revealedTurnSchema = z.discriminatedUnion('outcome', [
  z.object({
    ...everyReveal,
    ...afterAnswer,
    outcome: z.enum(ANSWERED_OUTCOMES),
    stolenBy: z.string().nullable(),
    /** The Thief whose time ran out without a Confirmed selection. */
    timedOutThief: z.string().nullable().default(null),
  }),
  z.object({
    ...everyReveal,
    outcome: z.enum(UNANSWERED_OUTCOMES),
    position: z.null(),
    ask: z.null(),
    answer: z.null(),
  }),
]);

/** One type per step. A revealed Turn has no Position and no Answer when it ended before the Answer (`UNANSWERED_OUTCOMES`). */
export const turnSchema = z.discriminatedUnion('step', [placingTurnSchema, stealingTurnSchema, revealedTurnSchema]);
export type Turn = z.infer<typeof turnSchema>;
export type PlacingTurn = Extract<Turn, { step: 'placing' }>;
export type StealingTurn = Extract<Turn, { step: 'stealing' }>;
export type RevealedTurn = Extract<Turn, { step: 'revealed' }>;
export type AnsweredTurn = Exclude<RevealedTurn, { position: null }>;
export type UnansweredTurn = Extract<RevealedTurn, { position: null }>;

export const tableSchema = z.object({
  paused: z.boolean(),
  turnSkip: z.array(z.string()),
  collections: z.array(z.string()),
  deck: z.array(cardSchema),
  upcoming: z.array(z.string()),
  droppedCards: z.array(cardSchema),
  order: z.array(z.string()),
  turnIndex: z.number().int(),
  round: z.number().int(),
  target: z.number().int(),
  turn: turnSchema,
  tieBreak: z.array(z.string()).nullable(),
  lastTrade: z.object({ id: z.number().int(), playerId: z.string(), card: cardSchema }).nullable(),
});
export type Table = z.infer<typeof tableSchema>;

export const standingSchema = z.object({ playerId: z.string(), place: z.number().int() });

const lobbyPhase = {
  phase: z.literal('lobby'),
  table: z.null(),
  result: z.null(),
  /** The Intro that runs now. */
  introId: z.string().nullable().default(null),
};
const playingPhase = { phase: z.literal('playing'), table: tableSchema, result: z.null() };
const endedPhase = { phase: z.literal('ended'), table: tableSchema, result: z.array(standingSchema) };

/** The running game just before a move. The deck is not copied: `drawn` holds the cards the move took from its top. */
export const undoEntrySchema = z.object({
  move: z.enum(MOVES),
  /** Null for the host's moves. */
  player: z.string().nullable(),
  snapshot: z.object({ ...playingPhase, players: z.array(playerSchema) }),
  drawn: z.array(cardSchema),
});
export type UndoEntry = z.infer<typeof undoEntrySchema>;

/** In seconds. */
export const clockSettingSchema = z.number().int().min(CLOCK_MIN_S).max(CLOCK_MAX_S);
/** In seconds. */
export const songStartSchema = z.number().int().min(0).max(SONG_START_MAX_S);

export const settingsSchema = z.object({
  times: z.object({
    selection: clockSettingSchema,
    answerVoice: clockSettingSchema,
    answerType: clockSettingSchema,
    steal: clockSettingSchema,
    thiefSelection: clockSettingSchema,
    autoAdvance: clockSettingSchema,
  }),
  answerMode: z.enum(ANSWER_MODES),
  songStart: songStartSchema,
  phoneHost: z.string().nullable(),
}) satisfies z.ZodType<GameSettings>;

const everyPhase = {
  players: z.array(playerSchema),
  removed: z.array(z.object({ id: z.string(), playerKey: z.string() })),
  target: z.number().int(),
  settings: settingsSchema,
  undo: z.array(undoEntrySchema),
};

/** A saved game of an older version can have a tap between two Cards of the same year, which is no Position now. */
const withoutSelectionOffPositions = <Game extends { players: Player[]; table: Table }>(game: Game): Game => {
  const { players, table } = game;
  const { turn } = table;

  if (turn.step !== 'placing' || turn.selection === null || turn.position !== null) {
    return game;
  }

  const timeline = players.find(({ id }) => id === turn.playerId)?.timeline ?? [];

  return positionsOf(timeline).includes(turn.selection)
    ? game
    : { ...game, table: { ...table, turn: { ...turn, selection: null } } };
};

/**
 * One type per phase: the table comes with the start of the game and stays for the end screen. The first schema of the
 * pipe reports a wrong phase together with the other misfits. Give a new field a `.default()`: the saved games still
 * fit. With any other change raise `oldestVersion` of `game` in `SAVED_RENAMES`: an old saved game then opens an empty
 * lobby.
 */
export const gameSchema = z
  .looseObject({ phase: z.enum(PHASES), ...everyPhase })
  // Without it a field with a default does not fit the types of the pipe.
  .transform((game): unknown => game)
  .pipe(
    z.discriminatedUnion('phase', [
      z.object({ ...lobbyPhase, ...everyPhase }),
      z.object({ ...playingPhase, ...everyPhase }),
      z.object({ ...endedPhase, ...everyPhase }),
    ]),
  )
  .transform((game) => ({
    ...(game.phase === 'playing' ? withoutSelectionOffPositions(game) : game),
    undo: game.undo.map((entry) => ({ ...entry, snapshot: withoutSelectionOffPositions(entry.snapshot) })),
  }));
export type GameState = z.infer<typeof gameSchema>;
export type LobbyGame = Extract<GameState, { phase: 'lobby' }>;
export type PlayingGame = Extract<GameState, { phase: 'playing' }>;
export type EndedGame = Extract<GameState, { phase: 'ended' }>;
/** A game with a table: it runs or has ended. */
export type StartedGame = PlayingGame | EndedGame;

export const newGame = (): LobbyGame => ({
  phase: 'lobby',
  players: [],
  removed: [],
  table: null,
  target: DEFAULT_TARGET,
  settings: DEFAULT_SETTINGS,
  result: null,
  introId: null,
  undo: [],
});
