/**
 * @jest-environment jsdom
 */
import { act, type ReactNode } from 'react';

import { DEFAULT_SETTINGS, MAX_TOKENS, type PlayingTvView } from '../../../shared/game';
import { MUSIC_PROBLEMS } from '../../../shared/music';
import { HostControlsContext, hostedGameOf } from '../../hostControls/hostControls';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { mount } from '../../testing/mount';
import { makeReveal, makeRevealedTurn, makeTable, makeTvPlayer } from '../../testing/viewFixtures';
import { KNOWN_ANSWER_SHOW_MS, TOKEN_FLIES_AT_MS } from './reveal/KnownAnswerSign';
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
  canOmitSong: true,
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

describe('the sign of a right Answer', () => {
  const answered = (verdict: 'pending' | 'given' | 'none', tokenGranted: boolean, turnId = 'turn-1') =>
    gameWith({
      ...view,
      table: makeTable({
        turn: makeRevealedTurn({
          position: 0,
          reveal: makeReveal({ turnId, answer: { title: '', artist: '', mode: 'voice', verdict, tokenGranted } }),
        }),
      }),
    });
  const wait = (ms: number): void => act(() => jest.advanceTimersByTime(ms));

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('comes when the host gives the Token, sends a Token to the player, and stays for the whole Reveal', () => {
    const { byTestId, rerender } = mount(answered('pending', false));
    expect(byTestId('known-answer-sign')).toBeNull();

    rerender(answered('given', true));
    expect(byTestId('known-answer-sign')?.textContent).toMatch(/\+1$/);
    expect(byTestId('known-answer-sign')?.querySelector('[data-tokens]')).not.toBeNull();
    wait(TOKEN_FLIES_AT_MS - 1);
    expect(document.querySelector('[data-testid="known-answer-token"]')).toBeNull();
    wait(1);
    expect(document.querySelector('[data-testid="known-answer-token"]')).not.toBeNull();
    wait(KNOWN_ANSWER_SHOW_MS - TOKEN_FLIES_AT_MS);

    expect(document.querySelector('[data-testid="known-answer-token"]')).toBeNull();
    wait(60_000);
    expect(byTestId('known-answer-sign')).not.toBeNull();
    expect(byTestId('reveal-answer-text')).toBeNull();
  });

  it('shows the new Token in the player list only when the flying one lands', () => {
    const { container, rerender } = mount(answered('pending', false));
    const tokensOf = (id: string) =>
      container.querySelector(`[data-player-id="${id}"] [data-tokens]`)?.getAttribute('aria-label');
    const { tokensOf: textOf } = DICTIONARY.pl;

    rerender(answered('given', true));
    wait(KNOWN_ANSWER_SHOW_MS - 1);
    expect([tokensOf('Kasia'), tokensOf('Ola')]).toEqual([textOf(1, MAX_TOKENS), textOf(2, MAX_TOKENS)]);
    wait(1);
    expect([tokensOf('Kasia'), tokensOf('Ola')]).toEqual([textOf(2, MAX_TOKENS), textOf(2, MAX_TOKENS)]);
  });

  it.each([
    { mode: 'type' as const, title: 'Kryzysowa', artist: 'Kombii', text: '„Kryzysowa” · „Kombii”' },
    { mode: 'type' as const, title: '', artist: '', text: undefined },
    { mode: 'voice' as const, title: '', artist: '', text: undefined },
  ])(
    'has the text of the player under it only when they typed one ($mode, "$title")',
    ({ mode, title, artist, text }) => {
      const answer = { title, artist, mode, verdict: 'given' as const, tokenGranted: true };
      const turn = makeRevealedTurn({ position: 0, reveal: makeReveal({ answer }) });
      const { byTestId } = mount(gameWith({ ...view, table: makeTable({ turn }) }));

      expect(byTestId('known-answer-sign')).not.toBeNull();
      expect(byTestId('reveal-answer-text')?.textContent).toBe(text);
    },
  );

  it.each([
    { name: 'the host says no', verdict: 'none' as const },
    { name: 'the player is at the Token cap', verdict: 'given' as const },
  ])('does not come when $name', ({ verdict }) => {
    const { byTestId, rerender } = mount(answered('pending', false));

    rerender(answered(verdict, false));

    expect(byTestId('known-answer-sign')).toBeNull();
  });

  it('waits for the end of the Reveal animation when the app accepted the Answer', () => {
    const { byTestId, rerender } = mount(answered('none', false, 'turn-0'));

    rerender(answered('given', true));
    expect(byTestId('reveal-animation')).not.toBeNull();
    expect(byTestId('known-answer-sign')).toBeNull();
    act(() => byTestId('reveal-skip')?.click());

    expect(byTestId('known-answer-sign')).not.toBeNull();
  });

  it('sends no second Token after a reload of the TV, but sends one again after an Undo of the Verdict', () => {
    const { byTestId, rerender } = mount(answered('given', true));
    wait(TOKEN_FLIES_AT_MS);
    expect(byTestId('known-answer-sign')).not.toBeNull();
    expect(document.querySelector('[data-testid="known-answer-token"]')).toBeNull();

    rerender(answered('pending', false));
    rerender(answered('given', true));
    wait(TOKEN_FLIES_AT_MS);

    expect(document.querySelector('[data-testid="known-answer-token"]')).not.toBeNull();
  });
});
