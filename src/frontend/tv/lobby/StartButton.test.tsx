/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DEFAULT_SETTINGS } from '../../../shared/game';
import { HostControlsContext } from '../../hostControls/hostControls';
import { DICTIONARY } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { SCENE_IDS } from '../../shared/rules';
import { mount } from '../../testing/mount';
import { StartButton } from './StartButton';

jest.mock('../../shared/postAction', () => ({
  ...jest.requireActual('../../shared/postAction'),
  postAction: jest.fn(),
}));

const t = DICTIONARY.pl;
const SCENE_MS = 5_000;
const RESEND_MS = 2_000;
const START = ['/api/host/game/start', { introId: 'intro-1' }];
const STOP = ['/api/host/game/stop-intro', { introId: 'intro-1' }];

const startButton = (introId: string | null) => (
  <HostControlsContext.Provider value={{ t, sender: 'tv', game: null }}>
    <StartButton missing={[]} target={10} settings={DEFAULT_SETTINGS} introId={introId} onSettings={() => undefined} />
  </HostControlsContext.Provider>
);
const requests = () => jest.mocked(postAction).mock.calls.map(([url, body]) => [url, body]);

const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

const playToTheEnd = async (): Promise<void> => {
  for (const _scene of SCENE_IDS) {
    await pass(SCENE_MS);
  }
};

const realFetch = globalThis.fetch;

const answerLoading = (progress: { done: number; total: number } | null): void => {
  globalThis.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ progress }) })) as unknown as typeof fetch;
};

beforeEach(() => {
  jest.mocked(postAction).mockReset().mockResolvedValue(null);
  answerLoading(null);
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('a refused start', () => {
  it.each([
    ['not-connected' as const, true],
    ['deck-empty' as const, false],
  ])('%s: says why with no Intro, and offers the Spotify login only when it helps', async (problem, hasLogin) => {
    jest.mocked(postAction).mockResolvedValue(problem);
    const { byTestId } = mount(startButton(null));

    await act(async () => byTestId('start-game')?.click());

    expect(requests()).toEqual([['/api/host/game/start-intro', {}]]);
    expect(byTestId('intro')).toBeNull();

    expect(byTestId('start-problem')?.textContent).toContain(t.gameErrors[problem]);
    expect(byTestId('connect-spotify')?.textContent).toBe(hasLogin ? t.connectSpotify : undefined);
  });

  it.each(['already-started' as const, 'intro-over' as const])(
    '%s: says nothing, because another screen was faster',
    async (problem) => {
      jest.mocked(postAction).mockResolvedValue(problem);
      const { byTestId } = mount(startButton(null));

      await act(async () => byTestId('start-game')?.click());

      expect(byTestId('start-problem')).toBeNull();
    },
  );
});

describe('the Intro that runs', () => {
  it.each([
    ['intro-go', '/api/host/game/start'],
    ['intro-back-to-lobby', '/api/host/game/stop-intro'],
  ])('%s sends the id of this Intro', async (button, address) => {
    const { byTestId } = mount(startButton('intro-1'));

    await act(async () => byTestId(button)?.click());

    expect(requests()).toEqual([[address, { introId: 'intro-1' }]]);
  });

  it('takes "Zaczynamy" also when the answer to the start of the Intro is still on its way', async () => {
    jest.mocked(postAction).mockReturnValueOnce(new Promise(() => undefined));
    const { byTestId, rerender } = mount(startButton(null));
    await act(async () => byTestId('start-game')?.click());
    rerender(startButton('intro-1'));

    await act(async () => byTestId('intro-go')?.click());

    expect(requests().at(-1)).toEqual(['/api/host/game/start', { introId: 'intro-1' }]);
  });

  it('shows that the Cards load, also when another screen started the game', async () => {
    answerLoading({ done: 2, total: 5 });
    const { byTestId } = mount(startButton('intro-1'));

    await act(async () => undefined);

    expect(byTestId('deck-loading-count')?.textContent).toBe(t.deckLoadingCount(2, 5));
  });

  it.each(['intro-go', 'intro-back-to-lobby'])('%s: a lost request shows its problem in the Intro', async (button) => {
    jest.mocked(postAction).mockResolvedValue('failed');
    const { byTestId } = mount(startButton('intro-1'));

    await act(async () => byTestId(button)?.click());

    expect(byTestId('intro')?.textContent).toContain(t.gameErrors.failed);
  });

  it('does not show the problem of an earlier Intro', async () => {
    jest.mocked(postAction).mockResolvedValue('failed');
    const { byTestId, rerender } = mount(startButton('intro-1'));
    await act(async () => byTestId('intro-go')?.click());

    rerender(startButton('intro-2'));

    expect(byTestId('start-problem')).toBeNull();
  });
});

describe('the end of the Intro', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('starts the game once, with no click', async () => {
    mount(startButton('intro-1'));

    await playToTheEnd();
    await pass(RESEND_MS * 2);

    expect(requests()).toEqual([START]);
  });

  it('repeats a lost start request until the server takes it, and shows the problem until then', async () => {
    jest
      .mocked(postAction)
      .mockImplementation(
        jest.requireActual<typeof import('../../shared/postAction')>('../../shared/postAction').postAction,
      );
    globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('no network'));
    const { byTestId } = mount(startButton('intro-1'));

    await playToTheEnd();
    expect(byTestId('intro')?.textContent).toContain(t.gameErrors.failed);
    await pass(RESEND_MS);
    await pass(RESEND_MS);
    expect(requests()).toEqual([START, START, START]);

    jest.mocked(postAction).mockResolvedValue(null);
    await pass(RESEND_MS);
    await pass(RESEND_MS * 2);

    expect(requests()).toEqual([START, START, START, START]);
    expect(byTestId('start-problem')).toBeNull();
  });

  it.each([null, 'intro-2'])('sends nothing more when the Intro is gone (the next one: %s)', async (nextIntroId) => {
    jest.mocked(postAction).mockResolvedValue('failed');
    const { rerender } = mount(startButton('intro-1'));
    await playToTheEnd();

    rerender(startButton(nextIntroId));
    await pass(RESEND_MS * 2);

    expect(requests()).toEqual([START]);
  });

  it('does not repeat the start request after "Wróć do lobby", also when that request is lost', async () => {
    jest.mocked(postAction).mockResolvedValue('failed');
    const { byTestId } = mount(startButton('intro-1'));
    await playToTheEnd();

    await act(async () => byTestId('intro-back-to-lobby')?.click());
    await pass(RESEND_MS * 2);

    expect(requests()).toEqual([START, STOP]);
  });
});
