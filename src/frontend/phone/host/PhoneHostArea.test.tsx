/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import {
  DEFAULT_SETTINGS,
  type EndedPlayerView,
  type LobbyPlayerView,
  type PlayerView,
  type PlayingPlayerView,
} from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { fetchWithCollections } from '../../testing/fetchWithCollections';
import { fetchWithMusic } from '../../testing/fetchWithMusic';
import { mount, type Mounted } from '../../testing/mount';
import { makePhoneView } from '../../testing/viewFixtures';
import { PhoneHostArea } from './PhoneHostArea';
import { PhoneHostButton } from './PhoneHostButton';

const t = DICTIONARY.pl;
const SETTINGS = { ...DEFAULT_SETTINGS, phoneHost: 'Ola' };
const UNDO = { move: 'next', player: 'Kasia', depth: 1 } as const;
const PLAYING: PlayingPlayerView = makePhoneView({
  phoneHost: {
    turnId: 'turn-1',
    undo: UNDO,
    next: { kind: 'turn', playerId: 'Ola' },
    canOmitSong: true,
    settings: SETTINGS,
    hostDataVersions: { collections: 'v1', music: 'v1' },
  },
});
const LOBBY: LobbyPlayerView = {
  ...PLAYING,
  phase: 'lobby',
  table: null,
  selection: null,
  phoneHost: { settings: SETTINGS, hostDataVersions: { collections: 'v1', music: 'v1' }, introId: null },
};
const ENDED: EndedPlayerView = {
  ...PLAYING,
  phase: 'ended',
  standings: [],
  selection: null,
  phoneHost: { undo: UNDO },
};
const LOBBY_BUTTONS = [
  'collection-rock',
  'collection-pop',
  'collection-jazz',
  'host-sheet-players',
  'host-sheet-settings',
  'start-game',
];
const otherPlayer = <View extends PlayerView>(view: View): View => ({ ...view, phoneHost: null });

describe('PhoneHostArea', () => {
  const fetchMock = jest.fn();
  let screen: Mounted;

  beforeAll(() => Object.assign(globalThis, { fetch: fetchWithCollections(fetchWithMusic(fetchMock)) }));
  beforeEach(() => {
    jest.useFakeTimers();
    fetchMock.mockReset().mockResolvedValue({ ok: true });
    screen = mount(null);
  });
  afterEach(() => void jest.useRealTimers());

  const show = (view: PlayerView): Promise<void> =>
    act(async () =>
      screen.rerender(
        <PhoneHostArea t={t} view={view} playerKey="key-1">
          {view.phase === 'playing' && <PhoneHostButton />}
        </PhoneHostArea>,
      ),
    );
  const click = (testId: string): Promise<void> => act(async () => screen.byTestId(testId)!.click());
  const passTime = (ms: number): Promise<void> => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
  const isOpen = (): boolean => screen.byTestId('host-sheet') !== null;
  const closeSheet = (): Promise<void> =>
    act(async () => void screen.byTestId('host-sheet')!.dispatchEvent(new Event('close')));
  const sentUrls = (): string[] => fetchMock.mock.calls.map(([url]: [string]) => url);

  const sheetButtons = (): (string | undefined)[] =>
    [...screen.byTestId('host-sheet')!.querySelectorAll('button')].map(({ dataset }) => dataset.testid);

  const reloadPage = (): void => {
    screen.unmount();
    screen = mount(null);
  };

  it.each([
    ['the Lobby', LOBBY, LOBBY_BUTTONS],
    [
      'a game',
      PLAYING,
      ['next-turn', 'pause-toggle', 'undo', 'omit-song', 'host-sheet-players', 'host-sheet-settings'],
    ],
    ['the results', ENDED, ['undo', 'ranking-end-game']],
  ])('in %s opens the sheet of the phase with one "Host" button, only for the Phone host', async (_name, view, ids) => {
    await show(otherPlayer(view));
    expect(screen.byTestId('host-sheet-open')).toBeNull();

    await show(view);
    expect(screen.container.querySelectorAll('[data-testid="host-sheet-open"]')).toHaveLength(1);
    expect(isOpen()).toBe(false);

    await click('host-sheet-open');
    expect(sheetButtons()).toEqual(['host-sheet-close', ...ids]);
  });

  describe('the end of a game', () => {
    it('opens the sheet after 5 s, and "Host" opens it again after a close', async () => {
      await show(PLAYING);
      await show(ENDED);
      await passTime(4_999);
      expect(isOpen()).toBe(false);

      await passTime(1);
      expect(isOpen()).toBe(true);

      await closeSheet();
      await passTime(60_000);
      expect(isOpen()).toBe(false);

      await click('host-sheet-open');
      expect(isOpen()).toBe(true);
    });

    it('closes the sheet of the game first, so the host sees their own result', async () => {
      await show(PLAYING);
      await click('host-sheet-open');
      await show(ENDED);

      expect(isOpen()).toBe(false);
    });

    it('does not open the sheet again when the host opened and closed it before', async () => {
      await show(PLAYING);
      await show(ENDED);
      await click('host-sheet-open');
      await closeSheet();
      await passTime(60_000);

      expect(isOpen()).toBe(false);
    });

    it.each<[string, PlayerView[]]>([
      ['after a reload on the results', [ENDED]],
      ['for a new Phone host on the results', [otherPlayer(PLAYING), otherPlayer(ENDED), ENDED]],
      ['when the role goes away before the 5 s', [PLAYING, ENDED, otherPlayer(ENDED), ENDED]],
      ['when the TV ends the game before the 5 s', [PLAYING, ENDED, LOBBY]],
      ['when an Undo comes before the 5 s', [PLAYING, ENDED, PLAYING]],
    ])('shows only the button %s', async (_name, views) => {
      for (const view of views) {
        await show(view);
      }

      await passTime(60_000);

      expect(isOpen()).toBe(false);
      expect(screen.byTestId('host-sheet-open')).not.toBeNull();
    });
  });

  describe('End game', () => {
    const askOnTheResults = async (): Promise<void> => {
      await show(ENDED);
      await click('host-sheet-open');
      await click('ranking-end-game');
    };

    it('asks first on the results, and the sheet stays open in the Lobby', async () => {
      await askOnTheResults();
      expect(screen.byTestId('confirm-dialog')?.textContent).toContain(t.rankingEndGameTitle);
      expect(sentUrls()).toEqual([]);

      await click('confirm-yes');
      expect(sentUrls()).toEqual(['/api/player/phone-host/game/end-game']);
      await show(LOBBY);

      expect(sheetButtons()).toEqual(['host-sheet-close', ...LOBBY_BUTTONS]);

      reloadPage();
      await show(LOBBY);
      expect(isOpen()).toBe(false);
    });

    it('asks first in the Settings of a running game, and the sheet stays open when the view comes before the answer', async () => {
      let answer: (res: unknown) => void = () => undefined;
      fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      await show(PLAYING);
      await click('host-sheet-open');
      await click('host-sheet-settings');
      await click('end-game');
      expect(screen.byTestId('confirm-dialog')?.textContent).toContain(t.confirmEndGame);

      await click('confirm-yes');
      await show(LOBBY);
      await act(async () => answer({ ok: true }));

      expect(isOpen()).toBe(true);
      expect(screen.byTestId('game-settings')).toBeNull();
    });

    it('has no End game in the Settings of the Lobby', async () => {
      await show(LOBBY);
      await click('host-sheet-open');
      await click('host-sheet-settings');

      expect(screen.byTestId('game-settings')).not.toBeNull();
      expect(screen.byTestId('end-game')).toBeNull();
    });

    it('shows a refusal on the results, and a later End game from the TV closes the sheet', async () => {
      fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'not-phone-host' }) });
      await askOnTheResults();
      await click('confirm-yes');

      expect(screen.byTestId('confirm-dialog')).toBeNull();
      expect(screen.byTestId('host-sheet-problem')?.textContent).toBe(t.gameErrors['not-phone-host']);

      await show(LOBBY);
      expect(isOpen()).toBe(false);
    });
  });

  it('sends the Undo of the results, and the sheet is closed in the last Turn', async () => {
    await show(ENDED);
    await click('host-sheet-open');
    await click('undo');
    await click('confirm-yes');
    expect(sentUrls()).toEqual(['/api/player/phone-host/game/undo']);
    await show(PLAYING);

    expect(isOpen()).toBe(false);
  });

  it('keeps the sheet of the results open when a slow action of the game gets its answer', async () => {
    let answer: (res: unknown) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await show(PLAYING);
    await click('host-sheet-open');
    await click('pause-toggle');
    await show(ENDED);
    await passTime(5_000);
    await act(async () => answer({ ok: true }));

    expect(isOpen()).toBe(true);
  });
});
