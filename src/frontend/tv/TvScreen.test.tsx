/**
 * @jest-environment jsdom
 */
import { DEFAULT_SETTINGS, type NextView, type PlayingTvView, type TableView } from '../../shared/game';
import { useViewStream } from '../shared/useViewStream';
import { mount } from '../testing/mount';
import {
  makeReveal,
  makeRevealedTurn,
  makeStealingTurn,
  makeTable,
  makeTimeline,
  makeTurn,
  makeTvPlayer,
} from '../testing/viewFixtures';
import { TvScreen } from './TvScreen';

jest.mock('../shared/useViewStream', () => ({ useViewStream: jest.fn() }));
jest.mock('./game/turn/useFlip', () => ({ useFlip: () => undefined }));

const KASIA = makeTvPlayer({ id: 'Kasia', phone: false, timeline: makeTimeline([1980]) });
const OLA = makeTvPlayer({ id: 'Ola', phone: false, timeline: makeTimeline([1990]) });
const VIEW: PlayingTvView = {
  phase: 'playing',
  undo: { move: 'next', player: null, depth: 1 },
  players: [KASIA, OLA],
  table: makeTable(),
  turnId: 'turn-1',
  problem: 'speaker-offline',
  songDurationMs: null,
  songPlayId: null,
  revealedSpotifyId: null,
  target: 10,
  settings: DEFAULT_SETTINGS,
  standings: null,
  next: { kind: 'turn', playerId: 'Ola' },
  canChangeSong: true,
};
const REVEALED = makeRevealedTurn({
  position: 0,
  clock: { name: 'autoAdvance', remainingMs: 5_000, frozen: false, durationMs: 10_000 },
  reveal: makeReveal({
    outcome: 'wrong',
    answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
  }),
});
const STEALING = makeStealingTurn({ position: 0 });

type ButtonState = 'active' | 'locked' | 'not there';

beforeEach(() => {
  Object.assign(globalThis, { fetch: () => new Promise(() => undefined) });
});

const buttonsOf = (view: Partial<PlayingTvView>, testIds: string[]): Record<string, ButtonState> => {
  jest.mocked(useViewStream).mockReturnValue({ ...VIEW, ...view });
  const { byTestId } = mount(<TvScreen />);

  return Object.fromEntries(
    testIds.map((testId) => {
      const button = byTestId<HTMLButtonElement>(testId);

      if (!button) {
        return [testId, 'not there'];
      }

      return [testId, button.matches(':disabled') ? 'locked' : 'active'];
    }),
  );
};

const PLACING_BUTTONS = ['retry-music', 'undo', 'seek-forward', 'omit-song', 'repeat-turn', 'host-position-0'];
const all = (testIds: string[], state: ButtonState): Record<string, ButtonState> =>
  Object.fromEntries(testIds.map((testId) => [testId, state]));

it('keeps the same audio element from the Lobby to the end of the game, so a new screen does not cut the sound', () => {
  jest.mocked(useViewStream).mockReturnValue(undefined);
  const { byTestId, rerender } = mount(<TvScreen />);
  const audio = byTestId('song-file');
  const { players, settings, undo, target } = VIEW;
  const turns = [makeTurn(), REVEALED].map((turn) => ({ ...VIEW, table: makeTable({ turn }) }));
  const end = { phase: 'ended', players, settings, undo, target, table: makeTable({ turn: REVEALED }), standings: [] };
  const later = [...turns, end].map((view) => {
    jest.mocked(useViewStream).mockReturnValue(view);
    rerender(<TvScreen />);

    return byTestId('song-file');
  });

  expect(audio).not.toBeNull();
  expect(later.map((element) => element === audio)).toEqual([true, true, true]);
});

describe('the host buttons of the TV', () => {
  it.each<{ step: string; turn: TableView['turn']; testIds: string[] }>([
    { step: 'the placing step', turn: makeTurn(), testIds: PLACING_BUTTONS },
    {
      step: 'the Answer step',
      turn: makeTurn({ confirmedSelection: 0 }),
      testIds: ['retry-music', 'host-voice', 'host-next', 'host-position-0'],
    },
    { step: 'the Steal window', turn: STEALING, testIds: ['retry-music', 'host-end-steal'] },
    {
      step: 'the Selection of a Phoneless Thief',
      turn: { ...STEALING, steal: { ...STEALING.steal, thief: { playerId: 'Ola', selecting: true, selection: null } } },
      testIds: ['retry-music', 'host-position-1'],
    },
    { step: 'the Reveal', turn: REVEALED, testIds: ['retry-music', 'next-turn', 'undo', 'seek-forward'] },
  ])('are disabled in their place during a Pause: $step', ({ turn, testIds }) => {
    expect(buttonsOf({ table: makeTable({ turn }) }, testIds)).toEqual(all(testIds, 'active'));
    expect(buttonsOf({ table: makeTable({ turn, paused: true }), canChangeSong: false }, testIds)).toEqual(
      all(testIds, 'locked'),
    );
  });

  it('still take the resume, the stop of the Auto-advance and the settings during a Pause', () => {
    const testIds = ['pause-toggle', 'auto-advance-stop', 'game-settings-open'];

    expect(buttonsOf({ table: makeTable({ turn: REVEALED, paused: true }) }, testIds)).toEqual(all(testIds, 'active'));
  });

  it('do not change the Song with no Card left to draw', () => {
    expect(buttonsOf({ canChangeSong: false }, PLACING_BUTTONS)).toEqual({
      ...all(PLACING_BUTTONS, 'active'),
      'omit-song': 'locked',
      'repeat-turn': 'locked',
    });
  });

  it.each<{ deck: string; next: NextView; nextButton: ButtonState }>([
    { deck: 'a Card to draw', next: { kind: 'nobody' }, nextButton: 'locked' },
    { deck: 'no Card to draw', next: { kind: 'end' }, nextButton: 'active' },
  ])('do not play the Song when nobody is left, with $deck', ({ next, nextButton }) => {
    const nobodyLeft: Partial<PlayingTvView> = {
      players: [],
      table: makeTable({ order: [], turn: REVEALED }),
      next,
      canChangeSong: false,
    };

    expect(buttonsOf(nobodyLeft, ['next-turn', 'retry-music', 'seek-forward', 'pause-toggle'])).toEqual({
      'next-turn': nextButton,
      'retry-music': 'locked',
      'seek-forward': 'locked',
      'pause-toggle': 'active',
    });
  });

  it.each([STEALING, REVEALED])('have no Omit song and no Repeat turn in the step $step', (turn) => {
    const testIds = ['omit-song', 'repeat-turn'];

    expect(buttonsOf({ table: makeTable({ turn }), canChangeSong: false }, testIds)).toEqual(all(testIds, 'not there'));
  });
});
