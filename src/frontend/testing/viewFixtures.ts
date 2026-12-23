import type {
  PlayerWithSpends,
  PublicCard,
  PublicPlayer,
  RevealView,
  Spends,
  TableView,
  TurnView,
  TvPlayer,
} from '../../shared/game';
import type { HostControls } from '../hostControls/hostControls';
import type { GameView } from '../phone/gameScreen';

type WithId<T extends { id: string }> = Partial<T> & Pick<T, 'id'>;
type PhoneViewChanges = Partial<Omit<GameView, 'me' | 'players' | 'table'>> & {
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

/** The part of the host controls that a screen outside a game has. */
export const NO_GAME = {
  turnId: null,
  next: null,
  canChangeSong: false,
  paused: false,
} as const satisfies Partial<HostControls>;

/** One Card for each year, with the title `T<year>` and the artist `A<year>`. */
export const makeTimeline = (sortedYears: number[]): PublicCard[] =>
  sortedYears.map((year) => ({ year, title: `T${year}`, artist: `A${year}` }));

/** Kasia selects a Position, and no Clock runs. */
export const makeTurn = (changes: Partial<TurnView> = {}): TurnView => ({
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

/** A right Position, with no Answer and no Steal. */
export const makeReveal = (changes: Partial<RevealView> = {}): RevealView => ({
  turnId: 'turn-1',
  card: { title: 'Baśka', artist: 'Wilki', year: 1992 },
  cover: null,
  outcome: 'right',
  answer: null,
  steals: [],
  stolenBy: null,
  ...changes,
});

/** The phone of Ola (`me`) in a running game with Kasia (`others`). The view lists `others` first, then `me`. */
export const makePhoneView = ({
  me: myChanges,
  others = [makePlayer({ id: 'Kasia' })],
  table,
  ...changes
}: PhoneViewChanges = {}): GameView => {
  const me = { ...makePlayer({ id: 'Ola' }), ...NO_SPENDS, ...myChanges };

  return {
    phase: 'playing',
    answerMode: 'voice',
    answerMs: 10_000,
    me,
    players: [...others, me],
    table: makeTable(table),
    standings: null,
    selection: null,
    phoneHost: null,
    ...changes,
  };
};
