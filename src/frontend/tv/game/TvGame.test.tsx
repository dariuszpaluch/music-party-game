/**
 * @jest-environment jsdom
 */
import { act, type ReactNode } from 'react';

import { DEFAULT_SETTINGS, type PlayingTvView } from '../../../shared/game';
import { MUSIC_PROBLEMS } from '../../../shared/music';
import { HostControlsContext, hostedGameOf } from '../../hostControls/hostControls';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { mount } from '../../testing/mount';
import { makeReveal, makeRevealedTurn, makeTable, makeTvPlayer } from '../../testing/viewFixtures';
import { TvGame } from './TvGame';

jest.mock('../../shared/postAction', () => ({ postAction: jest.fn() }));
jest.mock('./turn/useFlip', () => ({ useFlip: () => undefined }));
jest.mock('../useMusic', () => ({ useMusic: () => ({ status: undefined }) }));

const send = jest.mocked(postAction);

const reveal = makeReveal({
  turnId: 'turn-1',
  answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
});
const view: PlayingTvView = {
  phase: 'playing',
  undo: null,
  players: [makeTvPlayer({ id: 'Kasia' }), makeTvPlayer({ id: 'Ola' })],
  table: makeTable({ turn: makeRevealedTurn({ position: 0, reveal }) }),
  turnId: 'turn-1',
  problem: null,
  songDurationMs: null,
  songPlayId: null,
  revealedSpotifyId: null,
  target: 10,
  settings: DEFAULT_SETTINGS,
  standings: null,
  next: { kind: 'turn', playerId: 'Ola' },
  canChangeSong: true,
};

const gameWith = (shown: PlayingTvView): ReactNode => (
  <HostControlsContext.Provider value={{ t: DICTIONARY.pl, sender: 'tv', game: hostedGameOf(shown, shown.table) }}>
    <TvGame view={shown} />
  </HostControlsContext.Provider>
);

describe('the reason of a refused Verdict', () => {
  it('stays when the host clicks the locked pause button, and goes away with the next host action that is sent', async () => {
    let answerSeek = (_refused: GameProblem | null): void => undefined;
    send.mockImplementation(async (url) => (url.endsWith('/verdict') ? 'stale-turn' : null));
    send.mockReturnValueOnce(new Promise((resolve) => (answerSeek = resolve)));
    const { byTestId } = mount(gameWith(view));
    const click = (testId: string): Promise<void> => act(async () => byTestId(testId)?.click());
    const sentNames = () => send.mock.calls.map(([url]) => url.split('/').at(-1));

    await click('seek-forward');
    await click('verdict-give');
    await click('pause-toggle');

    expect(sentNames()).toEqual(['seek', 'verdict']);
    expect(byTestId('next-problem')?.textContent).toBe(DICTIONARY.pl.gameErrors['stale-turn']);

    await act(async () => answerSeek(null));
    await click('pause-toggle');

    expect(sentNames()).toEqual(['seek', 'verdict', 'pause']);
    expect(byTestId('next-problem')).toBeNull();
  });
});

describe('the banner of a Music problem', () => {
  const t = DICTIONARY.pl;
  const LOGIN_PROBLEMS_IN_GAME = ['not-connected', 'token-invalid'] as const;
  const mountWith = (problem: PlayingTvView['problem']) => mount(gameWith({ ...view, problem }));

  afterEach(() => window.history.replaceState(null, '', '/'));

  it.each(LOGIN_PROBLEMS_IN_GAME)('%s: offers the Spotify login and no retry', (problem) => {
    const { byTestId } = mountWith(problem);

    expect(byTestId('game-music-problem')?.textContent).toBe(`${t.musicProblems[problem]}Połącz Spotify`);
    expect(byTestId('connect-spotify')?.querySelector('svg')).not.toBeNull();
    expect(byTestId('retry-music')).toBeNull();
  });

  it.each(MUSIC_PROBLEMS.filter((problem) => !LOGIN_PROBLEMS_IN_GAME.some((lost) => lost === problem)))(
    '%s: offers the retry and no login',
    (problem) => {
      const { byTestId } = mountWith(problem);

      expect(byTestId('game-music-problem')?.textContent).toBe(`${t.musicProblems[problem]}Spróbuj ponownie`);
      expect(byTestId('connect-spotify')).toBeNull();
    },
  );

  it.each(['failed', 'no-public-url'] as const)(
    'says why the login did not finish (%s), and removes the mark from the address',
    (reason) => {
      window.history.replaceState(null, '', `/admin?spotify=${reason}`);

      const { byTestId } = mountWith('not-connected');

      expect(byTestId('game-music-problem')?.textContent).toBe(`${t.loginProblems[reason]}Połącz Spotify`);
      expect(window.location.search).toBe('');
    },
  );

  it('forgets why the login did not finish when the login is back, so the next lost login does not say it', () => {
    window.history.replaceState(null, '', '/admin?spotify=failed');
    const tvWith = (problem: PlayingTvView['problem']) => gameWith({ ...view, problem });
    const { byTestId, rerender } = mount(tvWith('not-connected'));

    rerender(tvWith(null));
    rerender(tvWith('not-connected'));

    expect(byTestId('game-music-problem')?.textContent).toBe(`${t.musicProblems['not-connected']}Połącz Spotify`);
  });

  it('keeps the text of another problem after a login that did not finish', () => {
    window.history.replaceState(null, '', '/admin?spotify=failed');

    const { byTestId } = mountWith('speaker-offline');

    expect(byTestId('game-music-problem')?.textContent).toBe(`${t.musicProblems['speaker-offline']}Spróbuj ponownie`);
  });
});
