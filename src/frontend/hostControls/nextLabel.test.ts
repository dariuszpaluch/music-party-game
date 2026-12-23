import type { NextView, PublicPlayer, RevealView, TableView, TurnView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { nextLabelOf, type NextInput } from './nextLabel';

const OLA: PublicPlayer = {
  id: 'Ola',
  name: 'Ola',
  color: '#33c0e4',
  avatar: 'avatar-1',
  phone: true,
  tokens: 2,
  timeline: [],
  stats: { steals: 0, right: 0 },
};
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
const tableOf = (turn: TurnView): TableView => ({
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
});
const view = (turn: TurnView, next: NextView): NextInput => ({ table: tableOf(turn), players: [OLA], next });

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
