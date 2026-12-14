// Game types and rules that both the server and the browser read.
import type { AvatarId } from './avatars';
import type { EditionCode } from './decks';
import type { MusicProblem } from './music';

/** Phases of a game. `ended`: the target was reached (or the deck ran out) and the end screen shows the result. */
export const PHASES = ['lobby', 'playing', 'ended'] as const;
export type Phase = (typeof PHASES)[number];

/** One colour per player, in join order: the player colours of the design (no yellow, red or lime; the 10th is a lavender). */
export const PLAYER_COLORS = [
  '#33C0E4',
  '#72F175',
  '#FFA43A',
  '#31E1C7',
  '#DBC8A6',
  '#B992FF',
  '#FBBFE6',
  '#A7C2FE',
  '#FB81B5',
  '#D9B8FF',
] as const;

/** The player colours before the v3 design, in the same order: a saved game gets the new colour of the same index. */
export const OLD_PLAYER_COLORS = [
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

/** Longest name; it also has to start with a capital letter. */
export const NAME_MAX_LENGTH = 10;

/** Tokens: each player starts with 2 and never holds more than 5. */
export const START_TOKENS = 2;
export const MAX_TOKENS = 5;
/** What a skip and a trade cost, in tokens. */
export const SKIP_COST = 1;
export const TRADE_COST = 3;
/** Cards that finish the game: the host picks a target between the limits in the lobby. */
export const DEFAULT_TARGET = 10;
export const MIN_TARGET = 5;
export const MAX_TARGET = 15;
/** Longest typed title or artist. */
export const ANSWER_MAX_LENGTH = 80;

/** Why the server refused a join. The phone shows the text of the code in its language. */
export const JOIN_ERRORS = [
  'name-empty',
  'name-too-long',
  'name-capital',
  'name-taken',
  'avatar-taken',
  'avatar-unknown',
  'lobby-full',
  'no-cards',
] as const;
export type JoinError = (typeof JOIN_ERRORS)[number];

/**
 * The game clocks the host sets in the settings, in seconds: the gap pick, the title step out loud and typed (the
 * title step takes the one of the answer mode), the steal window, the thief's gap pick and the auto-advance after
 * the reveal.
 */
export const TIMERS = ['gapPick', 'titleVoice', 'titleType', 'steal', 'thiefPick', 'autoNext'] as const;
export type Timer = (typeof TIMERS)[number];
/** Limits of a clock in the settings, in seconds. */
export const TIMER_MIN_S = 5;
export const TIMER_MAX_S = 180;
export const TIMER_STEP_S = 5;
/** Limits of the song start in the settings, in seconds. The max stays well under the length of any song in the decks. */
export const SONG_START_MAX_S = 90;
export const SONG_START_STEP_S = 5;
/** How the active player gives the title: typed on the phone or said out loud. The host chooses. */
export const ANSWER_MODES = ['type', 'voice'] as const;
export type AnswerMode = (typeof ANSWER_MODES)[number];
/** The token decision of an answer: `pending` waits for the host, `given` is +1 token, `none` is no token. */
export const VERDICTS = ['pending', 'given', 'none'] as const;
export type Verdict = (typeof VERDICTS)[number];

/**
 * The host's game settings. They stay between games. A clock reads its time when it starts, so a change applies from
 * the next clock. `answerMode`: the default of "Tytuł na telefonie". `songStart`: the second a song starts at.
 */
export type GameSettings = { times: Record<Timer, number>; answerMode: AnswerMode; songStart: number };
export const DEFAULT_SETTINGS: GameSettings = {
  times: { gapPick: 60, titleVoice: 10, titleType: 20, steal: 10, thiefPick: 10, autoNext: 20 },
  answerMode: 'type',
  // Many songs open with a slow intro: at 30 s most already have the vocals or the full band
  songStart: 30,
};
const MS_PER_S = 1_000;
/**
 * Whether a deck can start a game: each player gets a starting card and the first turn needs one more. The server
 * refuses `deck-empty` by this rule and the host screen lists the deck as missing by it.
 * @param cards - Cards in the deck (songs switched off do not count).
 * @param players - Players at the table.
 * @returns true when the game can start with this deck.
 */
export const deckIsEnough = (cards: number, players: number): boolean => cards > players;
/** How long the other players may steal after the lock-in, when the settings do not say otherwise. */
export const STEAL_MS = DEFAULT_SETTINGS.times.steal * MS_PER_S;
/** What a steal costs, in tokens. */
export const STEAL_COST = 1;
/**
 * The clocks of a turn besides the steal window: at most one runs at a time, and the step of the turn decides which
 * (`gapPick` while the active player picks a gap, `ask` while a phone answers "Znasz tytuł i wykonawcę?", `title` once a
 * gap is picked (and TAK given) and before the lock-in, `thiefPick` while the thief of the steal window picks a gap; the
 * steal window itself is frozen then; `autoNext` after the reveal and the host's verdict, then the next turn starts).
 */
export const CLOCKS = ['gapPick', 'ask', 'title', 'thiefPick', 'autoNext'] as const;
export type ClockName = (typeof CLOCKS)[number];
/** The time of the `ask` clock: fixed, no setting. */
export const ASK_MS = 10_000;

/**
 * The ask step "Znasz tytuł i wykonawcę?" of a phone's turn, after the gap is confirmed: `open` waits for NIE / TAK,
 * `yes` (TAK) is the title step, `no` is NIE or no answer in time (the gap is locked in with no answer). A seat without
 * a phone has no ask step (null), like a turn before its gap is confirmed.
 */
export const ASK_STEPS = ['open', 'yes', 'no'] as const;
export type AskStep = (typeof ASK_STEPS)[number];

/**
 * Steps of a turn. `guessing` ends with the lock-in. In it the gap pick runs while `gap` is null; once a gap is picked a
 * phone gets the ask step (`AskStep`), then the title step (a seat without a phone gets the title step at once). `stealing` is the countdown until the reveal. */
export const TURN_STEPS = ['guessing', 'stealing', 'revealed'] as const;
export type TurnStep = (typeof TURN_STEPS)[number];

/**
 * Result of a turn: `right` keeps the card on the timeline; `wrong`, `timeout` (the gap pick ran out) and `ended` (the
 * active player left) discard it.
 */
export const OUTCOMES = ['right', 'wrong', 'timeout', 'ended'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** A face-up card on a timeline. The Spotify id stays on the server. */
export type PublicCard = { title: string; artist: string; year: number };

/** A player as every screen may see it: never the seat token. `timeline` is sorted by year (empty in the lobby). `phone`: false for a player the host added by hand. */
export type PublicPlayer = {
  id: string;
  name: string;
  color: string;
  /** Picked by the player, or given by the server; no two players share one. */
  avatar: AvatarId;
  phone: boolean;
  tokens: number;
  timeline: PublicCard[];
  /** `steals`: cards this player took from another's turn. `right`: own turns where the gap was right. */
  stats: { steals: number; right: number };
};

/** One line of the final ranking. Equal scores share a place (1, 1, 3). */
export type Standing = { playerId: string; place: number };

/** A steal: who picked which gap of the active player's timeline. */
export type StealPick = { playerId: string; gap: number };

/**
 * The steal window. `remainingMs` is what is left when the view was made (the screen counts down from its own clock,
 * so a wrong clock on the TV does not matter); it stays the same while `frozen` (the game is paused).
 */
export type StealWindow = {
  remainingMs: number;
  frozen: boolean;
  durationMs: number;
  picks: StealPick[];
  /** The one thief of the window (null until someone presses "Kradnę!"). `picking`: the thief picks and the window waits. */
  thief: { playerId: string; picking: boolean } | null;
  /** Players who pressed "Nie kradnę" (final); the TV dims them. */
  passed: string[];
};

/** The running clock of the turn, read like the steal window: `remainingMs` when the view was made, still while `frozen`. */
export type ClockView = { name: ClockName; remainingMs: number; frozen: boolean; durationMs: number };

/** The current song after the reveal. Before the reveal no view has any of it. */
export type RevealView = {
  /** Names this turn for the host's verdict (a hash of the Spotify id, never the id itself). */
  turnId: string;
  card: PublicCard;
  cover: string | null;
  outcome: Outcome;
  answer: AnswerView | null;
  /** Every steal of the turn, first pick first. Each cost its player one token. */
  steals: StealPick[];
  /** The challenger who got the card, or null. */
  stolenBy: string | null;
};

/**
 * The answer after the reveal. `verdict` is `pending` while the host has to decide ("+1 żeton" / "Nie"; MP2 07 waits for
 * it before the auto-advance); `tokenGranted` says whether a token was really given (not at the cap). `mode` `voice`: no text.
 */
export type AnswerView = { title: string; artist: string; mode: AnswerMode; verdict: Verdict; tokenGranted: boolean };

/** The current turn. `gap` is the locked gap (index into the active player's timeline, 0 = before the first card). */
export type TurnView = {
  playerId: string;
  step: TurnStep;
  gap: number | null;
  /** The gap the active player has confirmed but not locked in yet (the title step), or null. */
  pickedGap: number | null;
  /** A tapped gap that is not confirmed (in the gap pick, or a new tap after "Zmień miejsce"); the TV shows it. Null otherwise. */
  selectedGap: number | null;
  /** Set while the step is `stealing`. */
  steal: StealWindow | null;
  /** The clock of the step (the gap pick, the ask step, then the title step while guessing), or null. */
  clock: ClockView | null;
  /** The ask step of a phone's turn; it stays `no` after NIE or a timeout until the next turn (the TV says so). */
  ask: AskStep | null;
  reveal: RevealView | null;
};

/** The last trade, for a short notice on the TV. `id` counts the trades, so a screen can tell a new one from one it has shown. */
export type TradeView = { id: number; playerId: string; card: PublicCard };

/**
 * The running game: round, turn order (player ids), the picked editions and the turn. `paused`: the host paused the
 * game. `pending`: late players (ids) who join the order when the next round starts.
 */
export type TableView = {
  paused: boolean;
  pending: string[];
  round: number;
  target: number;
  order: string[];
  editions: EditionCode[];
  turn: TurnView;
  trade: TradeView | null;
  /** Someone has reached the target: the round that runs is the last one. */
  lastRound: boolean;
  /** Tie-break: the ids of the tied leaders who play the extra turns; null in a normal game. */
  tieBreak: string[] | null;
};

/** The moves the host can undo. */
export const UNDO_MOVES = [
  'ask-yes',
  'ask-no',
  'lock-in',
  'reveal',
  'answer',
  'skip',
  'trade',
  'steal',
  'pass',
  'next',
  'disable',
  'repeat',
] as const;
export type UndoMove = (typeof UNDO_MOVES)[number];

/** The next undo step as the host screen shows it: the move and the name of the player who made it (if any). */
export type UndoView = {
  move: UndoMove;
  player: string | null;
  /** How many steps are on the stack. The host sends it back with the move, so a changed stack is refused. */
  depth: number;
};

/** How many moves back the host can go. */
export const UNDO_LIMIT = 20;

/**
 * What the host screen gets on its stream. `problem`: why the song of the turn does not play (host only). `target`:
 * the setting of the lobby. `standings`: the final ranking, set when the phase is `ended`.
 */
export type HostView = {
  phase: Phase;
  /** The move "Cofnij ruch" would undo; null when there is nothing to undo. */
  undo: UndoView | null;
  players: PublicPlayer[];
  table: TableView | null;
  /** Names the song of the turn (a hash, host only) so a late "Pomiń piosenkę" or "Powtórz turę" click cannot hit the next song. Null in the lobby. */
  turnId: string | null;
  problem: MusicProblem | null;
  /** Length of the song of the turn in ms, as the speaker reported it; null when unknown. Shown in the music bar. */
  songDurationMs: number | null;
  target: number;
  settings: GameSettings;
  standings: Standing[] | null;
};

/** What one phone gets on its stream: the game plus its own seat. */
export type PlayerView = {
  phase: Phase;
  /** The host's "Tytuł na telefonie": how every player gives the title (the phone has no switch). */
  answerMode: AnswerMode;
  /** How long the title step of this answer mode lasts now, in ms (the ask step says it before TAK). */
  titleMs: number;
  me: PublicPlayer;
  players: PublicPlayer[];
  table: TableView | null;
  standings: Standing[] | null;
  /** My own turn only: the gap I tapped but have not confirmed yet ("Zatwierdź miejsce"), or null. Never on the TV. */
  selectedGap: number | null;
};

/** What the phone of a removed player gets: the host took the seat away. */
export type RemovedView = { removed: true };

/** Why the server refused a game action. The host screen and the phone show the text of the code. */
export const GAME_ERRORS = [
  'no-players',
  'not-connected',
  'no-speaker',
  'deck-empty',
  'not-playing',
  'already-started',
  'not-your-turn',
  'bad-gap',
  'not-revealed',
  'no-answer',
  'verdict-decided',
  'paused',
  'not-guessing',
  'no-player',
  'stale-turn',
  'no-tokens',
  'not-stealing',
  'own-turn',
  'gap-taken',
  'already-stole',
  'already-passed',
  'steal-taken',
  'not-thief',
  'locked-in',
  'nothing-to-undo',
  'stale-undo',
  'time-over',
  'has-phone',
] as const;
export type GameError = (typeof GAME_ERRORS)[number];

/** Answer of `POST /api/join`: the seat the phone keeps in localStorage. */
export type Seat = { playerId: string; token: string };

/** Answer of `GET /api/host/join`: where the phones join. */
export type JoinLink = { url: string; qrSvg: string };

/** Name of the SSE event that carries a fresh view. */
export const VIEW_EVENT = 'view';
