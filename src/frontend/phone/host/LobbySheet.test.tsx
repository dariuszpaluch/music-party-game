/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { CollectionPickStatus } from '../../../shared/collections';
import { DEFAULT_SETTINGS, type LobbyPlayerView, type PlayerView } from '../../../shared/game';
import type { MusicStatus } from '../../../shared/music';
import { DICTIONARY } from '../../shared/i18n';
import { fetchWithCollections, SOME_COLLECTIONS } from '../../testing/fetchWithCollections';
import { fetchWithMusic, WORKING_MUSIC } from '../../testing/fetchWithMusic';
import { mount, type Mounted, typeInto } from '../../testing/mount';
import { makePhoneView } from '../../testing/viewFixtures';
import { PhoneHostArea } from './PhoneHostArea';
import { PhoneHostButton } from './PhoneHostButton';

const t = DICTIONARY.pl;
const HOST_DATA = { settings: DEFAULT_SETTINGS, hostDataVersions: { collections: 'v1', music: 'v1' } };
const GAME = makePhoneView({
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
  target: 10,
  table: null,
  selection: null,
  phoneHost: { ...HOST_DATA, introId: null },
};
const AFTER_TV_PICKED: LobbyPlayerView = {
  ...LOBBY,
  phoneHost: { ...HOST_DATA, introId: null, hostDataVersions: { collections: 'v2', music: 'v2' } },
};

describe('the Host sheet in the Lobby', () => {
  const fetchMock = jest.fn();
  let collections: CollectionPickStatus;
  let music: MusicStatus;
  let screen: Mounted;

  beforeAll(() =>
    Object.assign(globalThis, {
      fetch: fetchWithCollections(
        fetchWithMusic(fetchMock, () => music),
        () => collections,
      ),
    }),
  );
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true });
    collections = SOME_COLLECTIONS;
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

  const click = (testId: string): Promise<void> => act(async () => screen.byTestId(testId)!.click());

  const openSheet = async (view: PlayerView): Promise<void> => {
    await show(view);
    await click('host-sheet-open');
  };

  const shown = () => ({
    tiles: [...screen.byTestId('collections')!.querySelectorAll('button')].map((tile) => ({
      text: tile.textContent,
      isOn: tile.getAttribute('aria-pressed') === 'true',
      isLocked: tile.matches(':disabled'),
    })),
    summary: screen.byTestId('collections-summary')!.textContent,
  });

  const answerWith = (picked: string[], deckSize: number): void => {
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ ...collections, picked, deckSize }) }));
  };

  const sent = (): unknown[] =>
    fetchMock.mock.calls.map(([url, { method, headers, body }]) => [
      method,
      url,
      headers['X-Player-Key'],
      JSON.parse(body),
    ]);

  const moveTarget = async (target: string): Promise<void> => {
    typeInto(screen.byTestId<HTMLInputElement>('target')!, target);
    await act(async () => void window.dispatchEvent(new Event('pointerup')));
  };

  it('shows each Collection with its number of Songs and the sum, and a damaged one that cannot be picked', async () => {
    await openSheet(LOBBY);

    expect(shown()).toEqual({
      tiles: [
        { text: 'Rock40 piosenek', isOn: true, isLocked: false },
        { text: 'Pop2 piosenki', isOn: false, isLocked: false },
        { text: 'Jazzplik uszkodzony', isOn: false, isLocked: true },
      ],
      summary: '1 kolekcja · 40 piosenek',
    });
  });

  it('adds and drops a Collection with a tap', async () => {
    await openSheet(LOBBY);

    answerWith(['rock', 'pop'], 42);
    await click('collection-pop');
    expect(shown().summary).toBe('2 kolekcje · 42 piosenki');

    answerWith(['pop'], 2);
    await click('collection-rock');
    expect(shown().summary).toBe('1 kolekcja · 2 piosenki');

    expect(sent()).toEqual([
      ['POST', '/api/player/phone-host/collections', 'key-1', { code: 'pop', isChosen: true }],
      ['POST', '/api/player/phone-host/collections', 'key-1', { code: 'rock', isChosen: false }],
    ]);
  });

  it('shows a choice from the TV', async () => {
    await openSheet(LOBBY);
    collections = { ...SOME_COLLECTIONS, picked: ['pop'], deckSize: 2 };

    await show(AFTER_TV_PICKED);

    expect(shown().summary).toBe('1 kolekcja · 2 piosenki');
  });

  it('says when the choice is not saved', async () => {
    await openSheet(LOBBY);
    fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'collection-missing' }) });

    await click('collection-pop');

    expect(screen.byTestId('collections')!.querySelector('[role="alert"]')?.textContent).toBe(t.collectionsFailed);
    expect(shown().summary).toBe('1 kolekcja · 40 piosenek');
  });

  it('changes the Target from 5 to 20 Cards, and shows a change from the TV', async () => {
    await openSheet(LOBBY);
    const slider = screen.byTestId<HTMLInputElement>('target')!;
    expect([slider.min, slider.max, slider.value]).toEqual(['5', '20', '10']);

    await moveTarget('7');
    expect(sent()).toEqual([['POST', '/api/player/phone-host/game/target', 'key-1', { target: 7 }]]);

    await show({ ...LOBBY, target: 15 });
    expect(slider.value).toBe('15');
  });

  it('says why the server refused a Target', async () => {
    await openSheet(LOBBY);
    fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'already-started' }) });

    await moveTarget('7');

    expect(screen.byTestId('host-sheet-problem')?.textContent).toBe(t.gameErrors['already-started']);
  });

  it('has neither of them in a running game', async () => {
    await openSheet(GAME);

    expect(screen.byTestId('host-sheet')).not.toBeNull();
    expect(screen.byTestId('collections')).toBeNull();
    expect(screen.byTestId('target')).toBeNull();
  });

  const startButton = () => screen.byTestId<HTMLButtonElement>('start-game')!;
  const missingText = () => screen.byTestId('start-missing')?.textContent;

  it('starts the Intro with "Start gry" when nothing is missing', async () => {
    await openSheet(LOBBY);
    expect(startButton().textContent).toBe(t.startGame);
    expect(startButton().disabled).toBe(false);
    expect(missingText()).toBeUndefined();

    await click('start-game');

    expect(sent()).toEqual([['POST', '/api/player/phone-host/game/start-intro', 'key-1', {}]]);
    expect(screen.byTestId('host-sheet')).not.toBeNull();
  });

  it.each<[string, Partial<MusicStatus>, Partial<CollectionPickStatus>, string[]]>([
    ['no Spotify', { connected: false, speaker: null }, {}, [t.missing.spotify]],
    ['no Speaker', { speaker: null }, {}, [t.missing.speaker]],
    ['no Collection', {}, { picked: [], deckSize: 0 }, [t.missing.collection]],
    ['no Speaker and too few Cards', { speaker: null }, { deckSize: 1 }, [t.missing.speaker, t.missing.collection]],
  ])('locks "Start gry" and says what is missing: %s', async (_name, status, picked, missing) => {
    music = { ...WORKING_MUSIC, ...status };
    collections = { ...SOME_COLLECTIONS, ...picked };

    await openSheet(LOBBY);

    expect(startButton().disabled).toBe(true);
    expect(missingText()).toBe(t.startMissing(missing.join(', ')));
  });

  it('"Start gry" opens the closed Intro window again also when a Collection is missing', async () => {
    collections = { ...SOME_COLLECTIONS, picked: [], deckSize: 0 };
    await openSheet({ ...LOBBY, phoneHost: { ...HOST_DATA, introId: 'intro-1' } });
    await act(async () => void screen.byTestId('window-above-sheet')!.dispatchEvent(new Event('close')));
    expect(screen.byTestId('window-above-sheet')).toBeNull();

    await click('start-game');

    expect(screen.byTestId('window-above-sheet')).not.toBeNull();
    expect(sent()).toEqual([]);
  });

  it('locks "Start gry" with no player', async () => {
    await openSheet({ ...LOBBY, players: [] });

    expect(startButton().disabled).toBe(true);
    expect(missingText()).toBe(t.startMissing(t.missing.players));
  });

  it.each([
    ['deck-empty' as const, t.gameErrors['deck-empty']],
    ['already-started' as const, undefined],
  ])('a start refused with %s says why, but not when the TV was faster', async (error, text) => {
    await openSheet(LOBBY);
    fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error }) });

    await click('start-game');

    expect(screen.byTestId('start-problem')?.textContent).toBe(text);
  });
});
