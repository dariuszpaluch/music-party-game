import {
  DEFAULT_SETTINGS,
  type AnsweredRevealView,
  type PlacingTurnView,
  type PlayerWithSpends,
  type PlayingPlayerView,
  type PublicCard,
  type PublicPlayer,
  type RevealedTurnView,
  type RevealView,
  type Spends,
  type StealingTurnView,
  type TableView,
  type TvPlayer,
  type UnansweredRevealView,
} from '../../shared/game';

type WithId<T extends { id: string }> = Partial<T> & Pick<T, 'id'>;
type RevealedTurnChanges = Partial<Pick<RevealedTurnView, 'playerId' | 'cardKey' | 'clock' | 'ask'>> & {
  position?: number;
  reveal?: RevealView;
};
type PhoneViewChanges = Partial<Omit<PlayingPlayerView, 'me' | 'players' | 'table'>> & {
  me?: Partial<PlayerWithSpends>;
  others?: PublicPlayer[];
  table?: Partial<TableView>;
};

const NO_SPENDS: Spends = { canSkipSong: false, canTrade: false, canSteal: false };

/** The name is the id, unless the test gives one. */
export const makePlayer = (changes: WithId<PublicPlayer>): PublicPlayer => ({
  name: changes.id,
  color: '#33c0e4',
  avatar: 'avatar-1',
  phone: true,
  tokens: 2,
  timeline: [],
  stats: { steals: 0, right: 0 },
  ...changes,
});

/** The name is the id, unless the test gives one. */
export const makeTvPlayer = (changes: WithId<TvPlayer>): TvPlayer => ({
  ...makePlayer(changes),
  ...NO_SPENDS,
  away: false,
  ...changes,
});

/** One Card for each year, with the title `T<year>` and the artist `A<year>`. */
export const makeTimeline = (sortedYears: number[]): PublicCard[] =>
  sortedYears.map((year) => ({ year, title: `T${year}`, artist: `A${year}` }));

/** Kasia selects a Position, and no Clock runs. */
export const makeTurn = (changes: Partial<PlacingTurnView> = {}): PlacingTurnView => ({
  playerId: 'Kasia',
  cardKey: 'card-1',
  step: 'placing',
  position: null,
  confirmedSelection: null,
  selection: null,
  steal: null,
  clock: null,
  ask: null,
  reveal: null,
  ...changes,
});

/** Kasia gave the Answer at the Position 1, and nobody steals yet. */
export const makeStealingTurn = (changes: Partial<StealingTurnView> = {}): StealingTurnView => ({
  playerId: 'Kasia',
  cardKey: 'card-1',
  step: 'stealing',
  position: 1,
  confirmedSelection: null,
  selection: null,
  steal: { remainingMs: 8_000, frozen: false, durationMs: 10_000, confirmedSelections: [], thief: null, passed: [] },
  clock: null,
  ask: null,
  reveal: null,
  ...changes,
});

/** `position` is the Position of the Answer. A Reveal with no Answer has none, so it is not used there. */
export const makeRevealedTurn = ({
  position = 1,
  reveal = makeReveal(),
  ...changes
}: RevealedTurnChanges = {}): RevealedTurnView => {
  const turn = {
    playerId: 'Kasia',
    cardKey: 'card-1',
    step: 'revealed' as const,
    confirmedSelection: null,
    selection: null,
    steal: null,
    clock: null,
    ask: null,
    ...changes,
  };

  return reveal.answer ? { ...turn, position, reveal } : { ...turn, position: null, reveal };
};

/** The first Round of Kasia and Ola, in the Turn of Kasia. */
export const makeTable = (changes: Partial<TableView> = {}): TableView => ({
  paused: false,
  turnSkip: [],
  round: 1,
  target: 10,
  order: ['Kasia', 'Ola'],
  collections: [],
  turn: makeTurn(),
  trade: null,
  lastRound: false,
  tieBreak: null,
  ...changes,
});

/** A right Position, with an empty Answer and no Steal. */
export const makeReveal = (changes: Partial<AnsweredRevealView> = {}): AnsweredRevealView => ({
  turnId: 'turn-1',
  card: { title: 'Baśka', artist: 'Wilki', year: 1992 },
  cover: null,
  outcome: 'right',
  answer: { title: '', artist: '', mode: 'voice', verdict: 'none', tokenGranted: false },
  steals: [],
  stolenBy: null,
  timedOutThief: null,
  ...changes,
});

export const makeUnansweredReveal = (changes: Partial<UnansweredRevealView> = {}): UnansweredRevealView => ({
  turnId: 'turn-1',
  card: { title: 'Baśka', artist: 'Wilki', year: 1992 },
  cover: null,
  outcome: 'timeout',
  answer: null,
  steals: [],
  stolenBy: null,
  timedOutThief: null,
  ...changes,
});

/** The phone of Ola (`me`) in a running game with Kasia (`others`). The view lists `others` first, then `me`. */
export const makePhoneView = ({
  me: myChanges,
  others = [makePlayer({ id: 'Kasia' })],
  table,
  ...changes
}: PhoneViewChanges = {}): PlayingPlayerView => {
  const me = { ...makePlayer({ id: 'Ola' }), ...NO_SPENDS, ...myChanges };

  return {
    phase: 'playing',
    answerMode: 'voice',
    answerMs: 10_000,
    target: 10,
    times: DEFAULT_SETTINGS.times,
    me,
    players: [...others, me],
    table: makeTable(table),
    standings: null,
    selection: null,
    phoneHost: null,
    ...changes,
  };
};
