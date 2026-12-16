import { randomUUID } from 'crypto';
import { z } from 'zod';

import { AVATARS, isAvatarId, OLD_AVATAR_IDS } from '../../shared/avatars';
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
  STEAL_MS,
  SONG_START_MAX_S,
  TIMER_MAX_S,
  TIMER_MIN_S,
  TURN_STEPS,
  UNDO_MOVES,
  type GameSettings,
} from '../../shared/game';
import { MUSIC_PROBLEMS } from '../../shared/music';

export const cardSchema = z.object({
  trackId: z.string(),
  title: z.string(),
  artist: z.string(),
  year: z.number().int(),
  /** Some of the text or the year came from Spotify: the log shows the track id only. */
  spotify: z.boolean().optional(),
});
export type Card = z.infer<typeof cardSchema>;

export const playerSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  avatar: z.enum(AVATARS),
  /** Secret of the seat: the phone sends it to get the same player back. */
  token: z.string(),
  joinedAt: z.string(),
  /** False for a player the host added by hand: nobody holds the token. */
  phone: z.boolean().default(true),
  tokens: z.number().int().default(START_TOKENS),
  /** Face-up cards, sorted by year. Empty in the lobby. */
  timeline: z.array(cardSchema).default([]),
  stats: z
    .object({ steals: z.number().int().default(0), right: z.number().int().default(0) })
    .default({ steals: 0, right: 0 }),
});
export type Player = z.infer<typeof playerSchema>;

/**
 * Reads an answer saved before the verdicts: the old `correct` flag was the token decision, so `true` is `given` and
 * `false` is `none`.
 */
function withVerdict(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || !('correct' in raw) || 'verdict' in raw) return raw;
  const { correct, ...rest } = raw;
  return { ...rest, verdict: correct ? 'given' : 'none' };
}

/**
 * What the active player gave with the lock-in: typed text, or `mode: 'voice'` with no text. Set by every lock-in, also
 * an empty one and the title timeout. Never in a view before the reveal. `verdict` is the token decision: the reveal
 * sets `given` for a typed answer the app accepts and leaves `pending` otherwise, then the host picks `given` or `none`.
 * `tokenGranted` says whether a token was really given (not at the cap).
 */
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

/**
 * A clock of the turn (see `clock.ts`). Running: `endsAt` is the deadline (ms since 1970). Paused: `endsAt` is null and
 * `leftMs` holds the time left. `ms`: its full length, read from the settings when it started.
 */
export const clockSchema = z.object({
  name: z.enum(CLOCKS),
  endsAt: z.number().nullable(),
  leftMs: z.number().nullable(),
  ms: z.number(),
});
export type Clock = z.infer<typeof clockSchema>;

/**
 * The current turn. `gap` is set when the active player confirms a gap (the title step, still `guessing`) and kept by
 * the lock-in; `outcome` and `cover` are set by the reveal.
 */
export const turnSchema = z.object({
  /**
   * Random id of the turn. A host click names its turn by it, so a late click cannot act on the next turn. Random, not
   * a hash of the track: the id goes to the host screen before the reveal and must not give the song away. A game saved
   * before it gets an id when it is read.
   */
  id: z.string().default(() => randomUUID()),
  playerId: z.string(),
  card: cardSchema,
  step: z.enum(TURN_STEPS),
  gap: z.number().int().nullable(),
  /**
   * The gap the active player tapped in the gap pick but has not confirmed ("Zatwierdź miejsce"). It starts nothing;
   * the TV shows it as a preview. When the gap-pick clock runs out, the server takes it as confirmed.
   */
  selected: z.number().int().nullable().default(null),
  outcome: z.enum(OUTCOMES).nullable(),
  cover: z.string().nullable(),
  /** Why the song does not play; the host sees it with a retry button. */
  problem: z.enum(MUSIC_PROBLEMS).nullable(),
  /** Length of the song in ms as the speaker reported it when it started; null when unknown (the fake speaker). */
  durationMs: z.number().nullable().default(null),
  /** The answer of the lock-in; null before the lock-in and when there was none (the gap pick ran out, the player left). */
  answer: answerSchema.nullable().default(null),
  /** Steals of the turn in the order they came (the first right one wins). */
  steals: z.array(z.object({ playerId: z.string(), gap: z.number().int() })).default([]),
  /** While `stealing`: when the window ends (ms since 1970), or null while the game is paused. */
  stealEndsAt: z.number().nullable().default(null),
  /** Length of the window of this turn, for the countdown ring. */
  stealMs: z.number().default(STEAL_MS),
  /** While `stealing` and paused: the ms the window still has. */
  stealRemaining: z.number().nullable().default(null),
  /**
   * The one thief of the steal window (null until a challenger presses "Kradnę!"). `picking`: the thief-pick clock
   * runs and the steal window is frozen; false once the thief has picked or ran out of time.
   */
  thief: z.object({ playerId: z.string(), picking: z.boolean() }).nullable().default(null),
  /** Players who pressed "Nie kradnę" in this window; the pass is final. */
  passed: z.array(z.string()).default([]),
  stolenBy: z.string().nullable().default(null),
  /** The host stopped the auto-advance of this reveal: no `autoNext` clock runs, "Następny" goes on by hand. */
  autoNextStopped: z.boolean().default(false),
  /** The ask step of a phone's turn (`ASK_STEPS`); null before the gap is confirmed and for a seat without a phone. */
  ask: z.enum(ASK_STEPS).nullable().default(null),
  /** The clock of the step; null in a step without one (and in a game saved before the clocks: the next change starts it). */
  clock: clockSchema.nullable().default(null),
});
export type Turn = z.infer<typeof turnSchema>;

/** The running game. `deck` never leaves the server. `order` holds player ids; `turnIndex` points into it. */
export const tableSchema = z.object({
  /** The host paused the game: the music is paused and no phone can act. */
  paused: z.boolean().default(false),
  /** Late players (ids). They hold a card and tokens but join `order` when the next round starts. */
  pending: z.array(z.string()).default([]),
  editions: z.array(z.string()),
  deck: z.array(cardSchema),
  /**
   * Track ids that follow `deck`, in the shuffled order, still without the data a card needs (a deck file with only
   * Spotify links). The rules never read it: the deck loader moves them into `deck` (`decks/deckLoader.ts`).
   */
  upcoming: z.array(z.string()).default([]),
  discard: z.array(cardSchema),
  order: z.array(z.string()),
  turnIndex: z.number().int(),
  round: z.number().int(),
  target: z.number().int().default(DEFAULT_TARGET),
  turn: turnSchema,
  /** Tie-break: the tied leaders (ids) who take the turns now; the others skip. Null in a normal game. */
  tieBreak: z.array(z.string()).nullable().default(null),
  /** The last trade (a face-up card), shown on the TV for a few seconds. `id` counts the trades. */
  lastTrade: z.object({ id: z.number().int(), playerId: z.string(), card: cardSchema }).nullable().default(null),
});
export type Table = z.infer<typeof tableSchema>;

export const standingSchema = z.object({ playerId: z.string(), place: z.number().int() });

/**
 * One undo step: the game as it was just before a move. The deck is not copied (it is big): `drawn` holds the cards the
 * move took from its top, so an undo puts them back.
 */
export const undoEntrySchema = z.object({
  move: z.enum(UNDO_MOVES),
  /** Name of the player who made the move; null for the host's moves. */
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

/** One clock of the settings, in seconds. */
export const timerSchema = z.number().int().min(TIMER_MIN_S).max(TIMER_MAX_S);
const { times, answerMode, songStart } = DEFAULT_SETTINGS;
/** The song start of the settings, in seconds. */
export const songStartSchema = z.number().int().min(0).max(SONG_START_MAX_S);

/** The host's settings; a field missing in an older saved game reads as its default. */
export const settingsSchema = z.object({
  times: z
    .object({
      gapPick: timerSchema.default(times.gapPick),
      titleVoice: timerSchema.default(times.titleVoice),
      titleType: timerSchema.default(times.titleType),
      steal: timerSchema.default(times.steal),
      thiefPick: timerSchema.default(times.thiefPick),
      autoNext: timerSchema.default(times.autoNext),
    })
    .default(times),
  answerMode: z.enum(ANSWER_MODES).default(answerMode),
  songStart: songStartSchema.default(songStart),
}) satisfies z.ZodType<GameSettings>;

/** An older saved colour becomes the new colour of the same index; other colours stay. */
const newPlayerColor = (color: string): string => {
  const index = OLD_PLAYER_COLORS.findIndex((old) => old.toLowerCase() === color.toLowerCase());
  return index === -1 ? color : PLAYER_COLORS[index];
};

/** Applies `fn` to every player of the game and of every undo step. */
const mapPlayers = (raw: unknown, fn: (player: object) => unknown): unknown => {
  if (typeof raw !== 'object' || raw === null) return raw;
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

/** Every player (and every player of an undo step) gets the new colour of the same index. */
const withNewColors = (raw: unknown): unknown =>
  mapPlayers(raw, (p) => ('color' in p && typeof p.color === 'string' ? { ...p, color: newPlayerColor(p.color) } : p));

/** Every player (and every player of an undo step) with an old avatar name gets the new id. */
const withNewAvatarIds = (raw: unknown): unknown =>
  mapPlayers(raw, (p) =>
    'avatar' in p && typeof p.avatar === 'string' && Object.hasOwn(OLD_AVATAR_IDS, p.avatar)
      ? { ...p, avatar: OLD_AVATAR_IDS[p.avatar] }
      : p,
  );

/**
 * Reads a game saved before the avatars: every player without one gets a free avatar. The old undo steps hold players
 * without an avatar too, so they go (the seats changed anyway).
 */
const withAvatars = (raw: unknown): unknown => {
  if (typeof raw !== 'object' || raw === null || !('players' in raw) || !Array.isArray(raw.players)) return raw;
  const players = raw.players as { avatar?: unknown }[];
  if (players.every((player) => isAvatarId(player.avatar))) return raw;
  const taken = new Set(players.map((player) => player.avatar));
  // shortcut: a game never has more than 10 players, so the 12 avatars are enough
  const free = AVATARS.filter((id) => !taken.has(id));
  const given = players.map((player) => (isAvatarId(player.avatar) ? player : { ...player, avatar: free.shift() }));
  return { ...raw, players: given, undo: [] };
};

/** The whole game, saved as one kv document. `table` is set while the phase is `playing` (and stays for the end screen). */
export const gameSchema = z.preprocess(
  (raw) => withAvatars(withNewAvatarIds(withNewColors(raw))),
  z.object({
    phase: z.enum(PHASES),
    players: z.array(playerSchema),
    /** Seats the host took away: the phone with such a token is told it was removed. */
    removed: z.array(z.object({ id: z.string(), token: z.string() })).default([]),
    table: tableSchema.nullable().default(null),
    target: z.number().int().default(DEFAULT_TARGET),
    /** The host's settings: the clocks and the default answer mode. They stay between games. */
    settings: settingsSchema.default(DEFAULT_SETTINGS),
    result: z.array(standingSchema).nullable().default(null),
    /** Steps of "Cofnij ruch", the last one at the end. Cleared when the game starts or restarts and when the seats change. */
    undo: z.array(undoEntrySchema).default([]),
  }),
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
