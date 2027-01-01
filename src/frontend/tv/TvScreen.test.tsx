/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import {
  DEFAULT_SETTINGS,
  type LobbyTvView,
  type NextView,
  type PlayingTvView,
  type TableView,
} from '../../shared/game';
import type { SongFileEvent } from '../../shared/music';
import { useViewStream } from '../shared/useViewStream';
import { installWakeLock, removeWakeLock } from '../testing/fakeWakeLock';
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
  hostDataVersions: { collections: 'v1', music: 'v1' },
  revealedSpotifyId: null,
  target: 10,
  settings: DEFAULT_SETTINGS,
  standings: null,
  next: { kind: 'turn', playerId: 'Ola' },
  canOmitSong: true,
  introId: null,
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

const PLACING_BUTTONS = ['retry-music', 'undo', 'seek-forward', 'omit-song', 'host-position-0'];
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

describe('the sound of the TV', () => {
  const PLAY: SongFileEvent = {
    playId: 'one',
    tvId: 'tv-1',
    positionMs: 30_000,
    volume: 25,
    isPaused: false,
    hasEnded: false,
  };
  const play = jest.fn<Promise<void>, []>();
  let requests: string[];

  beforeEach(() => {
    requests = [];
    play.mockReset().mockResolvedValue(undefined);
    Object.assign(globalThis, {
      fetch: async (url: string) => {
        requests.push(url);

        return { ok: true };
      },
    });
    Object.assign(HTMLMediaElement.prototype, {
      play,
      pause: () => undefined,
      load: () => undefined,
    });
  });

  const openTv = (problem: PlayingTvView['problem']) => {
    const show = (shown: PlayingTvView['problem']) =>
      jest.mocked(useViewStream).mockReturnValue({ ...VIEW, problem: shown });
    show(problem);
    const { byTestId, rerender } = mount(<TvScreen />);
    const stream = () => jest.mocked(useViewStream).mock.lastCall![1]!;

    const send = async (event: SongFileEvent): Promise<void> => {
      await act(async () => stream().otherEvent!.onEvent(event as never));
      await act(async () => void byTestId('song-file')!.dispatchEvent(new Event('loadedmetadata')));
    };

    return {
      send,
      lose: () => act(() => stream().onLost?.()),
      audio: () => byTestId('song-file')!.getAttribute('src'),
      button: () => byTestId<HTMLButtonElement>('turn-sound-on'),
      retry: () => byTestId('retry-music'),
      click: () => act(async () => byTestId('turn-sound-on')!.click()),
      changeProblem: (next: PlayingTvView['problem']) => {
        show(next);
        rerender(<TvScreen />);
      },
      gameRequests: () => requests.filter((url) => url.includes('/game/')),
    };
  };

  const block = () => play.mockRejectedValue(new DOMException('no', 'NotAllowedError'));

  it('has no button while the browser allows the sound', async () => {
    const tv = openTv(null);
    await tv.send(PLAY);

    expect(tv.button()).toBeNull();
  });

  it('has a button after a block, and the click changes no song of Spotify', async () => {
    block();
    const tv = openTv(null);
    await tv.send(PLAY);
    await tv.send(null);
    expect(tv.button()?.textContent).toBe('Włącz dźwięk');

    play.mockResolvedValue(undefined);
    await tv.click();
    expect(tv.button()).toBeNull();
    expect(tv.gameRequests()).toEqual([]);
  });

  it('has the button in place of the retry when nothing plays, and the click starts the song of the Turn', async () => {
    block();
    const tv = openTv(null);
    await tv.send(PLAY);
    await tv.send(null);
    tv.changeProblem('sound-blocked');
    expect([tv.button()?.matches(':disabled'), tv.retry()]).toEqual([false, null]);

    play.mockResolvedValue(undefined);
    await tv.click();
    expect(tv.gameRequests()).toEqual(['/api/host/game/retry']);
    tv.changeProblem(null);
    expect(tv.button()).toBeNull();
  });

  it('is silent after a lost connection', async () => {
    const tv = openTv(null);
    await tv.send(PLAY);
    expect(tv.audio()).toBe('/api/host/song-files/one');
    tv.lose();

    expect(tv.audio()).toBeNull();
  });
});

describe('the host buttons of the TV', () => {
  it.each<{ step: string; turn: TableView['turn']; testIds: string[] }>([
    { step: 'the placing step', turn: makeTurn(), testIds: PLACING_BUTTONS },
    {
      step: 'the Answer step',
      turn: makeTurn({ confirmedSelection: 0 }),
      testIds: ['retry-music', 'host-voice', 'host-next', 'host-position-0'],
    },
    { step: 'the Steal window', turn: STEALING, testIds: ['retry-music', 'host-end-steal', 'omit-song'] },
    {
      step: 'the Selection of a Phoneless Thief',
      turn: { ...STEALING, steal: { ...STEALING.steal, thief: { playerId: 'Ola', selecting: true, selection: null } } },
      testIds: ['retry-music', 'host-position-1', 'omit-song'],
    },
    { step: 'the Reveal', turn: REVEALED, testIds: ['retry-music', 'next-turn', 'undo', 'seek-forward', 'omit-song'] },
  ])('are disabled in their place during a Pause: $step', ({ turn, testIds }) => {
    expect(buttonsOf({ table: makeTable({ turn }) }, testIds)).toEqual(all(testIds, 'active'));
    expect(buttonsOf({ table: makeTable({ turn, paused: true }), canOmitSong: false }, testIds)).toEqual(
      all(testIds, 'locked'),
    );
  });

  it('still take the resume, the stop of the Auto-advance and the settings during a Pause', () => {
    const testIds = ['pause-toggle', 'auto-advance-stop', 'game-settings-open'];

    expect(buttonsOf({ table: makeTable({ turn: REVEALED, paused: true }) }, testIds)).toEqual(all(testIds, 'active'));
  });

  it('do not change the Song with no Card left to draw', () => {
    expect(buttonsOf({ canOmitSong: false }, PLACING_BUTTONS)).toEqual({
      ...all(PLACING_BUTTONS, 'active'),
      'omit-song': 'locked',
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
      canOmitSong: false,
    };

    expect(buttonsOf(nobodyLeft, ['next-turn', 'retry-music', 'seek-forward', 'pause-toggle'])).toEqual({
      'next-turn': nextButton,
      'retry-music': 'locked',
      'seek-forward': 'locked',
      'pause-toggle': 'active',
    });
  });
});

describe('the screen of the TV', () => {
  afterEach(removeWakeLock);

  it('stays on from the Lobby into the game, with one lock', async () => {
    const wakeLock = installWakeLock();
    jest.mocked(useViewStream).mockReturnValue(undefined);
    const screen = mount(<TvScreen />);
    await act(async () => undefined);
    expect(wakeLock.held()).toBe(1);

    jest.mocked(useViewStream).mockReturnValue(VIEW);
    await act(async () => screen.rerender(<TvScreen />));
    expect(wakeLock.held()).toBe(1);
    expect(wakeLock.requests).toHaveLength(1);
  });
});

describe('the Intro that another screen starts', () => {
  const LOBBY: LobbyTvView = {
    ...VIEW,
    phase: 'lobby',
    undo: null,
    table: null,
    turnId: null,
    problem: null,
    songDurationMs: null,
    songPlayId: null,
    revealedSpotifyId: null,
    next: null,
    canOmitSong: false,
  };

  it.each([
    ['settings-open', 'lobby-settings'],
    ['rules-open', 'rules-screen'],
  ])('covers the window of %s, and the window is back after the return to the Lobby', (button, openWindow) => {
    const showIntro = (introId: string | null) =>
      jest.mocked(useViewStream).mockReturnValue({ ...LOBBY, introId } satisfies LobbyTvView);
    showIntro(null);
    const { byTestId, rerender } = mount(<TvScreen />);
    act(() => byTestId(button)?.click());
    const shown = () => ({ intro: byTestId('intro') !== null, window: byTestId(openWindow) !== null });
    expect(shown()).toEqual({ intro: false, window: true });

    showIntro('intro-1');
    rerender(<TvScreen />);
    expect(shown()).toEqual({ intro: true, window: false });

    showIntro(null);
    rerender(<TvScreen />);
    expect(shown()).toEqual({ intro: false, window: true });
  });
});
