/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { PhoneScreen } from './PhoneScreen';

type Fake =
  | { phase: 'lobby' | 'playing' | 'ended'; table: object | null; standings: object[] | null }
  | { removed: true };
let current: Fake | undefined;

const streamUrls: (string | null)[] = [];
jest.mock('../shared/useViewStream', () => ({
  useViewStream: (url: string | null) => {
    streamUrls.push(url);

    return { view: current, live: true };
  },
}));
jest.mock('./playerKey', () => ({
  readPlayerKey: () => ({ playerId: 'p1', playerKey: 't1' }),
  savePlayerKey: jest.fn(),
}));
jest.mock('./api', () => ({ playerExists: async () => true, openSession: async () => 'ok' }));
jest.mock('./PhoneGame', () => ({ PhoneGame: () => <div data-testid="phone-game-stub" /> }));
jest.mock('./PhoneEnd', () => ({ PhoneEnd: () => <div data-testid="phone-end-stub" /> }));
jest.mock('./PhoneLobby', () => ({ PhoneLobby: () => <div data-testid="phone-lobby-stub" /> }));

const LOBBY: Fake = { phase: 'lobby', table: null, standings: null };
const PLAYING: Fake = { phase: 'playing', table: { target: 10 }, standings: null };
const ENDED: Fake = { phase: 'ended', table: { target: 10 }, standings: [] };

describe('PhoneScreen rules', () => {
  let host: HTMLElement;
  let root: Root;
  const byId = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  const show = (view: Fake): void => {
    current = view;
    act(() => root.render(<PhoneScreen />));
  };

  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('opens the rules in the lobby', () => {
    show(LOBBY);
    act(() => byId('rules-open')?.click());

    expect(byId('phone-rules')).not.toBeNull();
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

  it('keeps the rules that I open myself on the end screen', () => {
    show(ENDED);
    act(() => byId('rules-open')?.click());

    expect(byId('phone-rules')).not.toBeNull();
  });
});
