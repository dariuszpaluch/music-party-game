/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DEFAULT_SETTINGS, type LobbyPlayerView, type PlayerView, type PlayingPlayerView } from '../../../shared/game';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { fetchWithCollections } from '../../testing/fetchWithCollections';
import { fetchWithMusic } from '../../testing/fetchWithMusic';
import { mount, type Mounted } from '../../testing/mount';
import { makePhoneView } from '../../testing/viewFixtures';
import { PhoneHostArea } from './PhoneHostArea';
import { PhoneHostButton } from './PhoneHostButton';

jest.mock('../../shared/postAction', () => ({
  ...jest.requireActual('../../shared/postAction'),
  postAction: jest.fn(),
}));

const t = DICTIONARY.pl;
const HOST_DATA = { settings: DEFAULT_SETTINGS, hostDataVersions: { collections: 'v1', music: 'v1' } };
const GAME: PlayingPlayerView = makePhoneView({
  phoneHost: {
    ...HOST_DATA,
    turnId: 'turn-1',
    undo: null,
    next: { kind: 'turn', playerId: 'Ola' },
    canOmitSong: true,
  },
});

const lobbyWith = (introId: string | null): LobbyPlayerView => ({
  ...GAME,
  phase: 'lobby',
  table: null,
  selection: null,
  phoneHost: { ...HOST_DATA, introId },
});

const LOBBY = lobbyWith(null);
const INTRO = lobbyWith('intro-1');
const START_INTRO = ['start-intro', {}];
const START_GAME = ['start', { introId: 'intro-1' }];
const STOP_INTRO = ['stop-intro', { introId: 'intro-1' }];

describe('the Intro window on the phone of the Phone host', () => {
  const showModal = jest.spyOn(HTMLDialogElement.prototype, 'showModal');
  let screen: Mounted;

  beforeAll(() => Object.assign(globalThis, { fetch: fetchWithCollections(fetchWithMusic(jest.fn())) }));
  beforeEach(() => {
    jest.mocked(postAction).mockReset().mockResolvedValue(null);
    showModal.mockClear();
    screen = mount(null);
  });
  afterAll(() => showModal.mockRestore());

  const show = (view: PlayerView): Promise<void> =>
    act(async () =>
      screen.rerender(
        <PhoneHostArea t={t} view={view} playerKey="key-1">
          {view.phase === 'playing' && <PhoneHostButton />}
        </PhoneHostArea>,
      ),
    );
  const click = (testId: string): Promise<void> => act(async () => screen.byTestId(testId)!.click());
  const introWindow = (): HTMLElement | null => screen.byTestId('window-above-sheet');
  const closeWindow = (): Promise<void> => act(async () => void introWindow()!.dispatchEvent(new Event('close')));
  const alertText = (): string | undefined => introWindow()?.querySelector('[role="alert"]')?.textContent;
  const topDialog = (): string | undefined => showModal.mock.contexts.at(-1)?.dataset.testid;
  const openDialogs = (): (string | undefined)[] =>
    [...screen.container.querySelectorAll('dialog')].map(({ dataset }) => dataset.testid);
  const sent = (): unknown[] =>
    jest
      .mocked(postAction)
      .mock.calls.map(([url, body, options]) => [
        url.replace('/api/player/phone-host/game/', ''),
        body,
        options?.headers,
      ]);
  const withKey = (...requests: unknown[][]): unknown[] =>
    requests.map((request) => [...request, { 'X-Player-Key': 'key-1' }]);

  const answerLater = (): ((refused: GameProblem | null) => Promise<void>) => {
    let answer: (refused: GameProblem | null) => void = () => undefined;
    jest.mocked(postAction).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

    return (refused) => act(async () => answer(refused));
  };

  it('opens with the sheet closed when the TV starts the Intro, and after a reload', async () => {
    await show(LOBBY);
    await show(INTRO);
    expect(openDialogs()).toEqual(['window-above-sheet']);
    expect(introWindow()?.textContent).toContain(t.introOnTv);

    screen.unmount();
    screen = mount(null);
    await show(INTRO);
    expect(openDialogs()).toEqual(['window-above-sheet']);
  });

  it('is not on the phone of another player', async () => {
    await show({ ...INTRO, phoneHost: null });

    expect(openDialogs()).toEqual([]);
  });

  it.each([
    { place: 'the sheet', buttons: [], dialogs: ['host-sheet'] },
    { place: 'Players', buttons: ['host-sheet-players'], dialogs: ['host-sheet', 'players-dialog'] },
  ])('opens above $place, and leaves it open when the TV goes back to the Lobby', async ({ buttons, dialogs }) => {
    await show(LOBBY);

    for (const button of ['host-sheet-open', ...buttons]) {
      await click(button);
    }

    await show(INTRO);
    expect(topDialog()).toBe('window-above-sheet');

    await show(LOBBY);
    expect(openDialogs()).toEqual(dialogs);
  });

  it('opens above the sheet also when the code of the sheet still loads', async () => {
    await show(LOBBY);
    act(() => screen.byTestId('host-sheet-open')!.click());
    await show(INTRO);

    expect(topDialog()).toBe('window-above-sheet');
  });

  it('"Zaczynamy" starts the game once, also before the answer to "Start gry"', async () => {
    await show(LOBBY);
    await click('host-sheet-open');
    answerLater();
    await click('start-game');
    await show(INTRO);
    const answerStart = answerLater();

    await click('intro-go');
    expect(screen.byTestId('intro-go')).toHaveProperty('disabled', true);
    expect(screen.byTestId('intro-back-to-lobby')).toHaveProperty('disabled', true);
    await show(GAME);
    await answerStart(null);

    expect(sent()).toEqual(withKey(START_INTRO, START_GAME));
    expect(openDialogs()).toEqual([]);
  });

  it('"Wróć do lobby" stops the Intro and opens the sheet with the Collections and "Start gry"', async () => {
    await show(INTRO);
    const answerStop = answerLater();
    await click('intro-back-to-lobby');
    await show(LOBBY);
    await answerStop(null);

    expect(sent()).toEqual(withKey(STOP_INTRO));
    expect(openDialogs()).toEqual(['host-sheet']);
    expect(screen.byTestId('collections')).not.toBeNull();
    expect(screen.byTestId('start-game')).not.toBeNull();
  });

  it.each([
    { refused: 'intro-over' as const, order: 'before the view', isAnswerFirst: true },
    { refused: 'intro-over' as const, order: 'after the view', isAnswerFirst: false },
    { refused: 'failed' as const, order: 'before the view', isAnswerFirst: true },
    { refused: 'failed' as const, order: 'after the view', isAnswerFirst: false },
  ])('"Wróć do lobby" opens the sheet in the Lobby also after $refused $order', async ({ refused, isAnswerFirst }) => {
    await show(INTRO);
    const answerStop = answerLater();
    await click('intro-back-to-lobby');

    if (isAnswerFirst) {
      await answerStop(refused);
      await show(LOBBY);
    } else {
      await show(LOBBY);
      await answerStop(refused);
    }

    expect(openDialogs()).toEqual(['host-sheet']);
  });

  it.each([
    { path: 'through the Lobby', views: [LOBBY, lobbyWith('intro-2')] },
    { path: 'at once', views: [lobbyWith('intro-2')] },
  ])('a slow answer to "Wróć do lobby" does not cover the next Intro that comes $path', async ({ views }) => {
    await show(INTRO);
    const answerStop = answerLater();
    await click('intro-back-to-lobby');

    for (const view of views) {
      await show(view);
    }

    await answerStop(null);

    expect(topDialog()).toBe('window-above-sheet');
  });

  it('opens no sheet over the reason when "Zaczynamy" is refused after a failed "Wróć do lobby"', async () => {
    jest.mocked(postAction).mockResolvedValueOnce('failed').mockResolvedValueOnce('no-players');
    await show(INTRO);
    await click('intro-back-to-lobby');
    await click('intro-go');
    await show(LOBBY);

    expect(openDialogs()).toEqual(['window-above-sheet']);
    expect(alertText()).toBe(t.gameErrors['no-players']);
  });

  it.each([
    ['intro-go', 'failed' as const],
    ['intro-back-to-lobby', 'failed' as const],
    ['intro-back-to-lobby', 'already-started' as const],
  ])('%s: a request refused with %s shows the reason, and the next Intro does not', async (button, problem) => {
    jest.mocked(postAction).mockResolvedValue(problem);
    await show(INTRO);

    await click(button);

    expect(openDialogs()).toEqual(['window-above-sheet']);
    expect(alertText()).toBe(t.gameErrors[problem]);
    expect(screen.byTestId('intro-go')).toHaveProperty('disabled', false);

    await show(lobbyWith('intro-2'));
    expect(alertText()).toBeUndefined();
  });

  it.each([
    { order: 'before the view', isAnswerFirst: true },
    { order: 'after the view', isAnswerFirst: false },
  ])('shows why the game did not start when the answer comes $order, until the host closes it', async (example) => {
    await show(INTRO);
    const answerStart = answerLater();
    await click('intro-go');

    if (example.isAnswerFirst) {
      await answerStart('no-players');
      await show(LOBBY);
    } else {
      await show(LOBBY);
      await answerStart('no-players');
    }

    expect(alertText()).toBe(t.gameErrors['no-players']);
    expect(screen.byTestId('intro-go')).toBeNull();

    await closeWindow();
    expect(openDialogs()).toEqual([]);
  });

  it.each(['already-started' as const, 'intro-over' as const, 'failed' as const])(
    'closes with no message after %s when the TV went back to the Lobby',
    async (problem) => {
      jest.mocked(postAction).mockResolvedValue(problem);
      await show(INTRO);
      await click('intro-go');
      await show(LOBBY);

      expect(openDialogs()).toEqual([]);
    },
  );

  it.each([
    { refused: 'not-phone-host' as const, when: 'before the role comes back', isAnswerFirst: true },
    { refused: 'not-phone-host' as const, when: 'after the role comes back', isAnswerFirst: false },
    { refused: 'spotify-failed' as const, when: 'before the role comes back', isAnswerFirst: true },
  ])('opens no window in the Lobby for $refused that comes $when', async ({ refused, isAnswerFirst }) => {
    await show(INTRO);
    const answerStart = answerLater();
    await click('intro-go');
    await show({ ...INTRO, phoneHost: null });

    if (isAnswerFirst) {
      await answerStart(refused);
      await show(LOBBY);
    } else {
      await show(LOBBY);
      await answerStart(refused);
    }

    expect(openDialogs()).toEqual([]);
  });

  it('does not bring an old refusal back after a game', async () => {
    jest.mocked(postAction).mockResolvedValue('no-players');
    await show(INTRO);
    await click('intro-go');
    await show(GAME);
    await show(LOBBY);

    expect(openDialogs()).toEqual([]);
  });

  it('stays closed for this Intro when the host closes it, "Host" and "Start gry" bring it back, and the next Intro opens it', async () => {
    await show(INTRO);
    await closeWindow();
    expect(openDialogs()).toEqual([]);

    await click('host-sheet-open');
    expect(openDialogs()).toEqual(['host-sheet', 'window-above-sheet']);
    expect(topDialog()).toBe('window-above-sheet');

    await closeWindow();
    await click('start-game');
    expect(openDialogs()).toEqual(['host-sheet', 'window-above-sheet']);

    await closeWindow();
    await show(lobbyWith('intro-2'));
    expect(openDialogs()).toEqual(['host-sheet', 'window-above-sheet']);
    expect(sent()).toEqual([]);
  });
});
