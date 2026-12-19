import {
  DEFAULT_SETTINGS,
  type NextView,
  type PlayerWithSpends,
  type RevealView,
  type TurnView,
} from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { mainScreen, nextLabelOf, type GameView } from './mainScreen';

const player = (id: string, years: number[] = [1990]): PlayerWithSpends => ({
  id,
  name: id,
  color: '#33c0e4',
  avatar: 'avatar-1',
  phone: true,
  tokens: 2,
  timeline: years.map((year) => ({ year, title: 'T', artist: 'A' })),
  stats: { steals: 0, right: 0 },
  canSkipSong: false,
  canTrade: false,
  canSteal: false,
});
const PLACING: TurnView = {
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
};
const REVEAL: RevealView = {
  turnId: 'turn-1',
  card: { title: 'Baśka', artist: 'Wilki', year: 1992 },
  cover: null,
  outcome: 'right',
  answer: null,
  steals: [],
  stolenBy: null,
};
const REVEALED: TurnView = { ...PLACING, step: 'revealed', position: 1, reveal: REVEAL };

const view = (turn: TurnView, next: NextView | null = null): GameView => ({
  phase: 'playing',
  undo: null,
  players: [player('Kasia', [1980, 1992, 2000]), player('Ola')],
  table: {
    paused: false,
    turnSkip: [],
    round: 1,
    target: 10,
    order: ['Kasia', 'Ola'],
    collections: [],
    turn,
    trade: null,
    lastRound: false,
    tieBreak: null,
  },
  turnId: 'turn-1',
  problem: null,
  songDurationMs: null,
  revealedSpotifyId: null,
  target: 10,
  settings: DEFAULT_SETTINGS,
  standings: null,
  next,
});

describe('mainScreen', () => {
  it('shows the Turn before the Reveal', () => {
    expect(mainScreen(view(PLACING), null)).toMatchObject({ kind: 'turn', active: { id: 'Kasia' } });
  });

  it('shows that nobody plays when the active player is not at the table', () => {
    expect(mainScreen(view({ ...PLACING, playerId: 'gone' }), null)).toEqual({ kind: 'nobody' });
    expect(mainScreen(view({ ...REVEALED, playerId: 'gone' }), null)).toEqual({ kind: 'nobody' });
  });

  it('plays the Reveal animation once, with the place of the card on the Timeline', () => {
    expect(mainScreen(view(REVEALED), null)).toMatchObject({
      kind: 'revealAnimation',
      animation: 'hit',
      reveal: REVEAL,
      thief: undefined,
      bounds: { before: 1980, after: 2000 },
    });
    expect(mainScreen(view(REVEALED), 'turn-1')).toMatchObject({ kind: 'reveal', reveal: REVEAL });
  });

  it('shows the Thief in the animation of a Steal', () => {
    const stolen = { ...REVEALED, reveal: { ...REVEAL, outcome: 'wrong' as const, stolenBy: 'Ola' } };

    expect(mainScreen(view(stolen), null)).toMatchObject({
      kind: 'revealAnimation',
      animation: 'stolen',
      thief: { id: 'Ola' },
      bounds: { before: 1980, after: 1992 },
    });
  });

  it('shows a Turn that ended with no card placed with no animation', () => {
    const ended = { ...REVEALED, position: null, reveal: { ...REVEAL, outcome: 'timeout' as const } };

    expect(mainScreen(view(ended), null)).toMatchObject({ kind: 'reveal' });
  });
});

describe('nextLabelOf', () => {
  const t = DICTIONARY.en;

  it('names the next player only after the Reveal', () => {
    expect(nextLabelOf(t, view(PLACING, { kind: 'turn', playerId: 'Ola' }))).toBe(t.nextAfterReveal);
    expect(nextLabelOf(t, view(REVEALED, { kind: 'turn', playerId: 'Ola' }))).toBe(t.nextPlayer('Ola'));
  });

  it('shows the results when Next ends the game', () => {
    expect(nextLabelOf(t, view(REVEALED, { kind: 'end' }))).toBe(t.showResults);
  });

  it('names nobody when nobody can play', () => {
    expect(nextLabelOf(t, view(REVEALED, { kind: 'nobody' }))).toBe(t.nextAfterReveal);
  });
});
