/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DEFAULT_SETTINGS, type PlayerView } from '../../shared/game';
import { installWakeLock, removeWakeLock } from '../testing/fakeWakeLock';
import { fetchWithCollections } from '../testing/fetchWithCollections';
import { fetchWithMusic } from '../testing/fetchWithMusic';
import { mount, type Mounted } from '../testing/mount';
import { PhoneScreen } from './PhoneScreen';

type Fake =
  | (Pick<PlayerView, 'phase' | 'target' | 'times'> & {
      table: object | null;
      standings: object[] | null;
      phoneHost?: object;
      players?: object[];
    })
  | { removed: true };
let current: Fake | undefined;

const streamUrls: (string | null)[] = [];
jest.mock('../shared/useViewStream', () => ({
  useViewStream: (url: string | null) => {
    streamUrls.push(url);

    return current;
  },
}));
let mockSession: 'ok' | 'gone' = 'ok';
jest.mock('./playerKey', () => ({
  readPlayerKey: () => ({ playerId: 'p1', playerKey: 't1' }),
  savePlayerKey: jest.fn(),
}));
jest.mock('./api', () => ({ playerExists: async () => true, openSession: async () => mockSession }));
jest.mock('./lobby/JoinForm', () => ({ JoinForm: () => <div data-testid="join-form-stub" /> }));
jest.mock('./PhoneGame', () => ({ PhoneGame: () => <div data-testid="phone-game-stub" /> }));
jest.mock('./end/PhoneEnd', () => ({ PhoneEnd: () => <div data-testid="phone-end-stub" /> }));
jest.mock('./lobby/PhoneLobby', () => ({ PhoneLobby: () => <div data-testid="phone-lobby-stub" /> }));

const RULES = { target: 10, times: DEFAULT_SETTINGS.times };
const LOBBY = { ...RULES, phase: 'lobby' as const, table: null, standings: null };
const PLAYING: Fake = { ...RULES, phase: 'playing', table: { target: 10 }, standings: null };
const ENDED = { ...RULES, phase: 'ended' as const, table: { target: 10 }, standings: [] };

describe('PhoneScreen rules', () => {
  let screen: Mounted;
  const byId = (id: string) => screen.byTestId(id);

  const show = (view: Fake): void => {
    current = view;
    screen.rerender(<PhoneScreen />);
  };

  beforeEach(() => {
    mockSession = 'ok';
    screen = mount(null);
  });

  it('opens the rules in the lobby', () => {
    show(LOBBY);
    act(() => byId('rules-open')?.click());

    expect(byId('phone-rules')).not.toBeNull();
  });

  it.each([
    ['lobby', LOBBY],
    ['end', ENDED],
  ])('shows the target and the times of the host in the rules of the %s screen, also after a change', (_name, view) => {
    const times = { ...DEFAULT_SETTINGS.times, selection: 45 };
    show({ ...view, target: 15, times });
    act(() => byId('rules-open')?.click());

    expect(byId('phone-rules')?.textContent).toContain('Zbierz 15 kart');
    expect(byId('phone-rules')?.textContent).toContain('Masz 45 s na wskazanie miejsca');

    show({ ...view, target: 20, times: { ...times, selection: 90 } });

    expect(byId('phone-rules')?.textContent).toContain('Zbierz 20 kart');
    expect(byId('phone-rules')?.textContent).toContain('Masz 90 s na wskazanie miejsca');
  });

  it('has no rules in a game', () => {
    show(PLAYING);

    expect(byId('rules-open')).toBeNull();
    expect(byId('phone-rules')).toBeNull();
  });

  it('closes the rules when the server no longer knows the player: the join form has none', async () => {
    mockSession = 'gone';
    show(LOBBY);
    act(() => byId('rules-open')?.click());
    await act(async () => undefined);

    expect(byId('join-form-stub')).not.toBeNull();
    expect(byId('rules-open')).toBeNull();
    expect(byId('phone-rules')).toBeNull();
  });

  it.each([
    ['end', ENDED, 'phone-end-stub'],
    ['removed', { removed: true } as Fake, 'phone-removed'],
  ])('does not bring the lobby rules back over the %s screen after the game started', (_name, last, shown) => {
    show(LOBBY);
    act(() => byId('rules-open')?.click());
    show(PLAYING);
    show(last);

    expect(byId('phone-rules')).toBeNull();
    expect(byId(shown)).not.toBeNull();
  });

  it('opens the stream only after the session cookie is set, and never with the Player key in the URL', async () => {
    streamUrls.length = 0;
    show(LOBBY);
    await act(async () => undefined);

    expect(streamUrls[0]).toBeNull();
    expect(streamUrls.at(-1)).toBe('/api/player/events');
  });

  it('keeps the Host sheet open from the results to the Lobby after End game, also with the rules open', async () => {
    Object.assign(globalThis, { fetch: fetchWithCollections(fetchWithMusic(async () => ({ ok: true }) as Response)) });
    show({ ...ENDED, phoneHost: { undo: null } });
    act(() => byId('rules-open')?.click());
    await act(async () => byId('host-sheet-open')?.click());
    act(() => byId('ranking-end-game')?.click());
    await act(async () => byId('confirm-yes')?.click());
    show({
      ...LOBBY,
      players: [],
      phoneHost: { settings: DEFAULT_SETTINGS, hostDataVersions: { collections: 'v1', music: 'v1' }, introId: null },
    });

    expect(byId('host-sheet-players')).not.toBeNull();
  });

  it('keeps the rules that I open myself on the end screen', () => {
    show(ENDED);
    act(() => byId('rules-open')?.click());

    expect(byId('phone-rules')).not.toBeNull();
  });
});

describe('PhoneScreen keeps the screen of the phone on', () => {
  const PAUSED: Fake = { ...PLAYING, table: { target: 10, paused: true } };
  let heldLocks: () => number;
  let screen: Mounted;

  const show = async (view: Fake | undefined): Promise<void> => {
    current = view;
    await act(async () => screen.rerender(<PhoneScreen />));
  };

  beforeEach(() => {
    mockSession = 'ok';
    heldLocks = installWakeLock().held;
    screen = mount(null);
  });

  afterEach(removeWakeLock);

  it.each([
    ['in the Lobby', LOBBY],
    ['in a game', PLAYING],
    ['in a pause', PAUSED],
  ])('%s', async (_name, view) => {
    await show(view);

    expect(heldLocks()).toBe(1);
  });

  it.each([
    ['on the end screen', ENDED],
    ['after the player was removed', { removed: true } as Fake],
  ])('not %s', async (_name, view) => {
    await show(PLAYING);
    await show(view);

    expect(heldLocks()).toBe(0);
  });

  it('not on the join form', async () => {
    mockSession = 'gone';
    await show(undefined);

    expect(screen.byTestId('join-form-stub')).not.toBeNull();
    expect(heldLocks()).toBe(0);
  });

  it('again in the Lobby after the end of a game', async () => {
    await show(ENDED);
    await show(LOBBY);

    expect(heldLocks()).toBe(1);
  });
});
