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
jest.mock('./DeckLoading', () => ({ DeckLoading: () => null }));

const t = DICTIONARY.pl;
const SCENE_MS = 5_000;

const startButton = (introId: string | null) => (
  <HostControlsContext.Provider value={{ t, sender: 'tv', game: null }}>
    <StartButton missing={[]} target={10} settings={DEFAULT_SETTINGS} introId={introId} onSettings={() => undefined} />
  </HostControlsContext.Provider>
);
const requests = () => jest.mocked(postAction).mock.calls.map(([url, body]) => [url, body]);

beforeEach(() => jest.mocked(postAction).mockReset().mockResolvedValue(null));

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

  it('starts the game with no click when it ends', async () => {
    jest.useFakeTimers();

    try {
      mount(startButton('intro-1'));

      for (const _scene of SCENE_IDS) {
        await act(async () => jest.advanceTimersByTime(SCENE_MS));
      }

      expect(requests()).toEqual([['/api/host/game/start', { introId: 'intro-1' }]]);
    } finally {
      jest.useRealTimers();
    }
  });
});
