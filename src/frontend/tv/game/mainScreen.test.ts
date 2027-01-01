import { DEFAULT_SETTINGS, type PlayingTvView, type TurnView } from '../../../shared/game';
import {
  makeReveal,
  makeRevealedTurn,
  makeTable,
  makeTimeline,
  makeTurn,
  makeTvPlayer,
  makeUnansweredReveal,
} from '../../testing/viewFixtures';
import { mainScreen } from './mainScreen';

const PLACING = makeTurn({ playerId: 'Kasia', step: 'placing' });
const REVEAL = makeReveal({
  turnId: 'turn-1',
  card: { title: 'Baśka', artist: 'Wilki', year: 1992 },
  outcome: 'right',
});
const REVEALED = makeRevealedTurn({ playerId: 'Kasia', reveal: REVEAL });

const view = (turn: TurnView): PlayingTvView => ({
  phase: 'playing',
  undo: null,
  players: [makeTvPlayer({ id: 'Kasia', timeline: makeTimeline([1980, 1992, 2000]) }), makeTvPlayer({ id: 'Ola' })],
  table: makeTable({ turn }),
  turnId: 'turn-1',
  problem: null,
  songDurationMs: null,
  songPlayId: null,
  hostDataVersions: { collections: 'v1', music: 'v1' },
  revealedSpotifyId: null,
  target: 10,
  settings: DEFAULT_SETTINGS,
  standings: null,
  next: { kind: 'turn', playerId: 'Ola' },
  canOmitSong: false,
  introId: null,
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
    const stolen = makeRevealedTurn({ reveal: { ...REVEAL, outcome: 'wrong', stolenBy: 'Ola' } });

    expect(mainScreen(view(stolen), null)).toMatchObject({
      kind: 'revealAnimation',
      animation: 'stolen',
      thief: { id: 'Ola' },
      bounds: { before: 1980, after: 1992 },
    });
  });

  it.each(['timeout', 'ended'] as const)('shows a Turn with the outcome %s with no animation', (outcome) => {
    const ended = makeRevealedTurn({ reveal: makeUnansweredReveal({ outcome }) });

    expect(mainScreen(view(ended), null)).toMatchObject({ kind: 'reveal' });
  });
});
