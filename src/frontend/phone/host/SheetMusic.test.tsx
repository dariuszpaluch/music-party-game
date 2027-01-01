/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DEFAULT_SETTINGS, type LobbyPlayerView, type PlayerView, type PlayingPlayerView } from '../../../shared/game';
import type { MusicStatus } from '../../../shared/music';
import { DICTIONARY } from '../../shared/i18n';
import { fetchWithCollections } from '../../testing/fetchWithCollections';
import { fetchWithMusic, WORKING_MUSIC } from '../../testing/fetchWithMusic';
import { mount, type Mounted, typeInto } from '../../testing/mount';
import { makePhoneView } from '../../testing/viewFixtures';
import { PhoneHostArea } from './PhoneHostArea';
import { PhoneHostButton } from './PhoneHostButton';

const t = DICTIONARY.pl;
const HOST_DATA = {
  settings: DEFAULT_SETTINGS,
  hostDataVersions: { collections: 'v1', music: 'v1' },
};
const GAME: PlayingPlayerView = makePhoneView({
  phoneHost: {
    ...HOST_DATA,
    turnId: 'turn-1',
    undo: null,
    next: { kind: 'turn', playerId: 'Ola' },
    canOmitSong: true,
  },
});
const LOBBY: LobbyPlayerView = {
  ...GAME,
  phase: 'lobby',
  table: null,
  selection: null,
  phoneHost: { ...HOST_DATA, introId: null },
};
const withNewMusic = (view: LobbyPlayerView): LobbyPlayerView => ({
  ...view,
  phoneHost: {
    ...HOST_DATA,
    introId: null,
    hostDataVersions: { ...HOST_DATA.hostDataVersions, music: 'v2' },
  },
});

describe('the music in the Host sheet', () => {
  const fetchMock = jest.fn();
  let music: MusicStatus;
  let screen: Mounted;

  beforeAll(() =>
    Object.assign(globalThis, {
      fetch: fetchWithCollections(fetchWithMusic(fetchMock, () => music)),
    }),
  );
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true });
    music = WORKING_MUSIC;
    screen = mount(null);
  });

  const show = (view: PlayerView): Promise<void> =>
    act(async () =>
      screen.rerender(
        <PhoneHostArea t={t} view={view} playerKey="key-1">
          {view.phase === 'playing' && <PhoneHostButton />}
        </PhoneHostArea>,
      ),
    );

  const openSheet = async (view: PlayerView, status: Partial<MusicStatus> = {}): Promise<void> => {
    music = { ...WORKING_MUSIC, ...status };
    await show(view);
    await act(async () => screen.byTestId('host-sheet-open')!.click());
  };

  const controls = (): string[] =>
    [...screen.byTestId('host-sheet-music')!.querySelectorAll('select, input, button')].map(({ id }) => id);

  const shownValues = (): string[] =>
    ['speaker', 'reveal-volume', 'quiet-volume'].map(
      (id) => screen.byTestId<HTMLInputElement | HTMLSelectElement>(id)!.value,
    );

  it.each([
    ['the Lobby', LOBBY],
    ['a game', GAME],
  ])('has only the Speaker and the two volumes in %s, and sends each change at once', async (_phase, view) => {
    await openSheet(view);
    expect(controls()).toEqual(['speaker', 'reveal-volume', 'quiet-volume']);
    expect(shownValues()).toEqual(['kitchen', '50', '25']);

    const speaker = screen.byTestId<HTMLSelectElement>('speaker')!;
    speaker.value = 'salon';
    await act(async () => void speaker.dispatchEvent(new Event('change', { bubbles: true })));

    for (const [slider, percent] of [
      ['reveal-volume', '80'],
      ['quiet-volume', '10'],
    ]) {
      typeInto(screen.byTestId<HTMLInputElement>(slider)!, percent);
      await act(async () => void window.dispatchEvent(new Event('pointerup')));
    }

    expect(fetchMock.mock.calls.map(([url, { headers, body }]) => [url, headers['X-Player-Key'], body])).toEqual([
      ['/api/player/phone-host/music/speaker', 'key-1', '{"deviceId":"salon"}'],
      ['/api/player/phone-host/music/reveal-volume', 'key-1', '{"percent":80}'],
      ['/api/player/phone-host/music/quiet-volume', 'key-1', '{"percent":10}'],
    ]);
    expect(screen.byTestId('host-sheet')).not.toBeNull();
  });

  it('shows a change from the TV', async () => {
    await openSheet(LOBBY);
    music = {
      ...WORKING_MUSIC,
      speaker: { id: 'salon', name: 'Salon' },
      revealVolume: 90,
      quietVolume: 5,
    };

    await show(withNewMusic(LOBBY));

    expect(shownValues()).toEqual(['salon', '90', '5']);
  });

  it.each(['not-connected', 'token-invalid'] as const)(
    'sends the host to the TV when Spotify is needed and says "%s", with no login button',
    async (problem) => {
      await openSheet(LOBBY, { connected: false, devices: [], problem });

      expect(screen.byTestId('host-sheet-connect-spotify')?.textContent).toBe('Połącz Spotify na TV');
      expect(screen.byTestId('host-sheet-music-problem')).toBeNull();
      expect(controls()).toEqual(['reveal-volume', 'quiet-volume']);
    },
  );

  it('says nothing about Spotify when every Song has a Song file', async () => {
    await openSheet(LOBBY, {
      connected: false,
      canPlaySongFiles: true,
      isSpotifyNeeded: false,
      speaker: null,
      devices: [],
      problem: 'not-connected',
    });

    expect(screen.byTestId('host-sheet-connect-spotify')).toBeNull();
    expect(screen.byTestId('host-sheet-music-problem')).toBeNull();
    expect(controls()).toEqual(['reveal-volume', 'quiet-volume']);
  });

  it('says why the Speaker refused a change', async () => {
    await openSheet(GAME);
    fetchMock.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: 'speaker-offline' }),
    });

    typeInto(screen.byTestId<HTMLInputElement>('quiet-volume')!, '10');
    await act(async () => void window.dispatchEvent(new Event('pointerup')));

    expect(screen.byTestId('host-sheet-music-problem')?.textContent).toBe(t.musicProblems['speaker-offline']);
  });
});
