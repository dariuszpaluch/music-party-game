import type { AvatarId } from './avatars';
import type { MusicProblem } from './music';

/** `ended`: the target was reached or the deck ran out. */
export const PHASES = ['lobby', 'playing', 'ended'] as const;
export type Phase = (typeof PHASES)[number];

/** One colour per player, in join order. */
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

export const NAME_MAX_LENGTH = 10;

export const START_TOKENS = 2;
export const MAX_TOKENS = 5;
export const SKIP_COST = 1;
export const TRADE_COST = 3;
export const DEFAULT_TARGET = 10;
export const MIN_TARGET = 5;
export const MAX_TARGET = 20;
export const ANSWER_MAX_LENGTH = 80;

export const JOIN_ERRORS = [
  'name-empty',
  'name-too-long',
  'name-capital',
  'name-taken',
  'avatar-taken',
  'avatar-unknown',
  'lobby-full',
  'no-cards',
  'too-many-joins',
] as const;
export type JoinError = (typeof JOIN_ERRORS)[number];

/** The clocks the host sets, in seconds. The Answer step takes `answerVoice` or `answerType` by the answer mode. */
export const CLOCK_SETTINGS = [
  'selection',
  'answerVoice',
  'answerType',
  'steal',
  'thiefSelection',
  'autoAdvance',
] as const;
export type ClockSetting = (typeof CLOCK_SETTINGS)[number];
export const CLOCK_MIN_S = 5;
export const CLOCK_MAX_S = 180;
export const CLOCK_STEP_S = 5;
/** The max stays well under the length of any song in the collections, so the song start needs no check against the song length. */
export const SONG_START_MAX_S = 90;
export const SONG_START_STEP_S = 5;
export const ANSWER_MODES = ['type', 'voice'] as const;
export type AnswerMode = (typeof ANSWER_MODES)[number];
/** Verdict `pending`: the host has not decided yet. */
export const VERDICTS = ['pending', 'given', 'none'] as const;
export type Verdict = (typeof VERDICTS)[number];

/**
 * Settings stay between games. A clock reads its time when it starts, so a change applies from the next clock.
 * `songStart` is in seconds. `phoneHost` is the player id of the Phone host; null: nobody ("Nikt").
 */
export type GameSettings = {
  times: Record<ClockSetting, number>;
  answerMode: AnswerMode;
  songStart: number;
  phoneHost: string | null;
};
export const DEFAULT_SETTINGS: GameSettings = {
  times: { selection: 60, answerVoice: 10, answerType: 20, steal: 10, thiefSelection: 10, autoAdvance: 20 },
  answerMode: 'type',
  songStart: 30,
  phoneHost: null,
};
const MS_PER_S = 1_000;
/** Each player gets a starting card and the first turn needs one more. */
export const deckIsEnough = (cards: number, players: number): boolean => cards > players;
export const STEAL_MS = DEFAULT_SETTINGS.times.steal * MS_PER_S;
export const STEAL_COST = 1;
/** How long the TV shows where the Thief put the card, before the reveal. */
export const STEAL_SHOWN_MS = 5_000;

/** The clocks of each step of a turn, besides the steal window. At most one runs at a time. */
export const PLACING_CLOCKS = ['selection', 'ask', 'answerStep'] as const;
export const STEALING_CLOCKS = ['thiefSelection'] as const;
export const REVEALED_CLOCKS = ['autoAdvance'] as const;
export type PlacingClock = (typeof PLACING_CLOCKS)[number];
export type StealingClock = (typeof STEALING_CLOCKS)[number];
export type RevealedClock = (typeof REVEALED_CLOCKS)[number];
export type ClockName = PlacingClock | StealingClock | RevealedClock;
export const ASK_MS = 10_000;

/** `no`: NIE or no answer in time. A Phoneless player has no ask step (null). */
export const ASK_STEPS = ['open', 'yes', 'no'] as const;
export type AskStep = (typeof ASK_STEPS)[number];

/** `placing` ends with the Answer. `stealing` is the countdown until the reveal. */
export type TurnStep = 'placing' | 'stealing' | 'revealed';

/** The outcomes of a turn with an Answer. `wrong` gives the card to a thief who is right, or drops it. */
export const ANSWERED_OUTCOMES = ['right', 'wrong'] as const;
/** The turn has no Position, and the card drops. `timeout`: the Selection clock ran out. `ended`: the active player left. */
export const UNANSWERED_OUTCOMES = ['timeout', 'ended'] as const;
export type Outcome = (typeof ANSWERED_OUTCOMES | typeof UNANSWERED_OUTCOMES)[number];

/** A face-up card on a timeline. The Song id stays on the server. */
export type PublicCard = { title: string; artist: string; year: number };

/** A player as every screen may see it: never the Player key. `timeline` is sorted by year. `phone` is false for a Phoneless player. */
export type PublicPlayer = {
  id: string;
  name: string;
  color: string;
  avatar: AvatarId;
  phone: boolean;
  tokens: number;
  timeline: PublicCard[];
  /** `steals`: cards this player took from another's turn. `right`: own turns where the Position was right. */
  stats: { steals: number; right: number };
};

/** What a player may spend tokens on now. The server works it out with the same rule that refuses the Move. */
export type Spends = { canSkipSong: boolean; canTrade: boolean; canSteal: boolean };

/** A player row of the TV view: the host's panel acts for a Phoneless player with these flags. */
export type PlayerWithSpends = PublicPlayer & Spends;

/** A player row of the TV. `away`: an Away player (GLOSSARY.md). */
export type TvPlayer = PlayerWithSpends & { away: boolean };

/** Equal scores share a place (1, 1, 3). */
export type Standing = { playerId: string; place: number };

export type ConfirmedSelection = { playerId: string; position: number };

/** `remainingMs` is what was left when the view was made; the screen counts down from its own clock. It stays the same while `frozen`. */
export type StealWindow = {
  remainingMs: number;
  frozen: boolean;
  durationMs: number;
  confirmedSelections: ConfirmedSelection[];
  /**
   * `selecting`: the thief selects a Position and the window waits. `selection`: the last tapped Position, not confirmed
   * yet. The TV shows it to the whole room, so it never says if it is right.
   */
  thief: { playerId: string; selecting: boolean; selection: number | null } | null;
  passed: string[];
};

/** Read like the steal window: `remainingMs` when the view was made, still while `frozen`. */
export type ClockView<Name extends ClockName = ClockName> = {
  name: Name;
  remainingMs: number;
  frozen: boolean;
  durationMs: number;
};

type EveryReveal = {
  /** Random, never made from the Song id. */
  turnId: string;
  card: PublicCard;
  /** The address of the image: `isFileCover` says whether it is from the Song file or from Spotify. */
  cover: string | null;
};

export type AnsweredRevealView = EveryReveal & {
  outcome: (typeof ANSWERED_OUTCOMES)[number];
  answer: AnswerView;
  /** First claim first. */
  steals: ConfirmedSelection[];
  stolenBy: string | null;
  /** The Thief whose time ran out without a Confirmed selection. */
  timedOutThief: string | null;
};

export type UnansweredRevealView = EveryReveal & {
  outcome: (typeof UNANSWERED_OUTCOMES)[number];
  answer: null;
  steals: [];
  stolenBy: null;
  timedOutThief: null;
};

/** Before the reveal no view has any of it. */
export type RevealView = AnsweredRevealView | UnansweredRevealView;

/** `tokenGranted` is false when the token was not given because the player was at the cap. `mode` `voice`: no text. */
export type AnswerView = { title: string; artist: string; mode: AnswerMode; verdict: Verdict; tokenGranted: boolean };

type TurnEveryStep = {
  playerId: string;
  /**
   * Names the Card of the Turn, with no song data and not the turn id. A new Card (Skip, Omit song, the next Turn)
   * gets a new key; a Trade and an Undo keep it. The phone keeps the typed Answer per key.
   */
  cardKey: string;
  /** Stays `no` after NIE or a timeout until the next turn. */
  ask: AskStep | null;
};

export type PlacingTurnView = TurnEveryStep & {
  step: 'placing';
  position: null;
  /** The Confirmed selection before the Answer (the Answer step). */
  confirmedSelection: number | null;
  /** The last tapped Position, not confirmed yet. The TV shows it to the whole room, so it never says if it is right. */
  selection: number | null;
  steal: null;
  clock: ClockView<PlacingClock> | null;
  reveal: null;
};

type TurnAfterPlacing = TurnEveryStep & { confirmedSelection: null; selection: null };

export type StealingTurnView = TurnAfterPlacing & {
  step: 'stealing';
  /** The Position of the Answer: an index into the active player's timeline, 0 = before the first card. */
  position: number;
  steal: StealWindow;
  clock: ClockView<StealingClock> | null;
  reveal: null;
};

type RevealedTurnEveryOutcome = TurnAfterPlacing & {
  step: 'revealed';
  steal: null;
  clock: ClockView<RevealedClock> | null;
};

/** `position`: the Position of the Answer. Null when the Turn ended with no Answer. */
export type RevealResult =
  | { position: number; reveal: AnsweredRevealView }
  | { position: null; reveal: UnansweredRevealView };

export type RevealedTurnView = RevealedTurnEveryOutcome & RevealResult;

/** One type per step. What a step does not have is null. */
export type TurnView = PlacingTurnView | StealingTurnView | RevealedTurnView;

/** `id` counts the trades, so a screen can tell a new one from one it has shown. */
export type TradeView = { id: number; playerId: string; card: PublicCard };

/** `turnSkip`: ids of the players with a Turn skip: they joined during the round and join the order when the next round starts. */
export type TableView = {
  paused: boolean;
  turnSkip: string[];
  round: number;
  target: number;
  order: string[];
  collections: string[];
  turn: TurnView;
  trade: TradeView | null;
  lastRound: boolean;
  /** The ids of the tied leaders who play the extra turns; null in a normal game. */
  tieBreak: string[] | null;
};

export const MOVES = [
  'ask-yes',
  'ask-no',
  'answer',
  'reveal',
  'verdict',
  'skip',
  'trade',
  'steal',
  'pass',
  'next',
  'omit-song',
] as const;
export type Move = (typeof MOVES)[number];

export type UndoView = {
  move: Move;
  player: string | null;
  /** The host sends it back with the move, so a changed stack is refused. */
  depth: number;
};

export const UNDO_LIMIT = 20;

/** What the host's Next does: start the Turn of `playerId`, end the game, or nothing, as nobody can play. */
export type NextView = { kind: 'turn'; playerId: string } | { kind: 'end' } | { kind: 'nobody' };

/** What a host reads from its own route, not from the view: the Collections, and the Speaker with the volumes. */
export type HostDataName = 'collections' | 'music';

/**
 * A new value tells the page to read that data again. Each open stream starts with new values, so a page that lost its
 * connection reads what it missed.
 */
export type HostDataVersions = Record<HostDataName, string>;

type TvEveryPhase = {
  undo: UndoView | null;
  players: TvPlayer[];
  target: number;
  settings: GameSettings;
  hostDataVersions: HostDataVersions;
};

type TvTurn = {
  /** Random, and new with each new Card, so a click that comes too late cannot hit the next song. */
  turnId: string;
  problem: MusicProblem | null;
  /** As the speaker reported it; null when unknown. */
  songDurationMs: number | null;
  /** New each time the song of the Turn plays from its Song start. Null when nothing played since the server started. */
  songPlayId: string | null;
  /** Only after the reveal. */
  revealedSpotifyId: string | null;
};

export type LobbyTvView = TvEveryPhase & { [Field in keyof TvTurn]: null } & {
  phase: 'lobby';
  table: null;
  standings: null;
  next: null;
  canOmitSong: false;
  /** New for each Intro. Null when no Intro runs. */
  introId: string | null;
};

export type PlayingTvView = TvEveryPhase &
  TvTurn & {
    phase: 'playing';
    table: TableView;
    standings: null;
    next: NextView;
    /** If the Host may use Omit song now, in any step of the Turn. False in a Pause and with no Card to draw. */
    canOmitSong: boolean;
    introId: null;
  };

/** An ended game keeps its last Turn. */
export type EndedTvView = TvEveryPhase &
  TvTurn & {
    phase: 'ended';
    table: TableView;
    standings: Standing[];
    next: null;
    canOmitSong: false;
    introId: null;
  };

export type TvView = LobbyTvView | PlayingTvView | EndedTvView;

/** The host data of the TV view that the Host sheet needs in each phase. Only the phone of the Phone host gets it. */
export type LobbyHostSheetView = Pick<LobbyTvView, 'settings' | 'hostDataVersions' | 'introId'>;
export type PlayingHostSheetView = Pick<
  PlayingTvView,
  'turnId' | 'undo' | 'next' | 'canOmitSong' | 'settings' | 'hostDataVersions'
>;
export type EndedHostSheetView = Pick<EndedTvView, 'undo'>;

type PlayerEveryPhase = {
  answerMode: AnswerMode;
  answerMs: number;
  target: number;
  times: GameSettings['times'];
  me: PlayerWithSpends;
  players: PublicPlayer[];
};

export type LobbyPlayerView = PlayerEveryPhase & {
  phase: 'lobby';
  table: null;
  standings: null;
  selection: null;
  phoneHost: LobbyHostSheetView | null;
};

export type PlayingPlayerView = PlayerEveryPhase & {
  phase: 'playing';
  table: TableView;
  standings: null;
  /** My own turn only. */
  selection: number | null;
  phoneHost: PlayingHostSheetView | null;
};

export type EndedPlayerView = PlayerEveryPhase & {
  phase: 'ended';
  table: TableView;
  standings: Standing[];
  selection: null;
  phoneHost: EndedHostSheetView | null;
};

export type PlayerView = LobbyPlayerView | PlayingPlayerView | EndedPlayerView;

export type RemovedView = { removed: true };

export const GAME_ERRORS = [
  'no-players',
  'not-connected',
  'no-speaker',
  'deck-empty',
  'not-playing',
  'already-started',
  'intro-over',
  'not-your-turn',
  'already-confirmed',
  'bad-position',
  'not-revealed',
  'no-answer',
  'verdict-decided',
  'paused',
  'no-player',
  'stale-turn',
  'no-tokens',
  'not-stealing',
  'own-turn',
  'position-taken',
  'already-stole',
  'already-passed',
  'steal-taken',
  'not-thief',
  'nothing-to-undo',
  'stale-undo',
  'time-over',
  'has-phone',
  'spotify-failed',
  'not-phone-host',
] as const;
export type GameError = (typeof GAME_ERRORS)[number];

/** The join answer. The phone keeps it to get the same Player back. */
export type JoinedPlayer = { playerId: string; playerKey: string };

export const PLAYER_KEY_HEADER = 'X-Player-Key';

export type JoinLink = { url: string; qrSvg: string };

export const VIEW_EVENT = 'view';
/** A stream sends it every `PING_MS`, so a screen can tell a dead stream from a game where nothing changes. */
export const PING_EVENT = 'ping';
export const PING_MS = 5_000;
