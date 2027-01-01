/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DEFAULT_SETTINGS, type PlayingHostSheetView, type PlayingPlayerView } from '../../../shared/game';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { fetchWithMusic } from '../../testing/fetchWithMusic';
import { mount, type Mounted, typeInto } from '../../testing/mount';
import { makePhoneView, makeReveal, makeRevealedTurn, makeTurn } from '../../testing/viewFixtures';
import { PhoneGame } from '../PhoneGame';
import { PlayerKeyContext } from '../usePlayerActions';
import { PhoneHostArea } from './PhoneHostArea';

jest.mock('../../shared/postAction', () => ({
  postAction: jest.fn(async () => null),
}));

const t = DICTIONARY.pl;
const SHEET_VIEW: PlayingHostSheetView = {
  turnId: 'turn-1',
  undo: { move: 'answer', player: 'Kasia', depth: 1 },
  next: { kind: 'turn', playerId: 'Ola' },
  canOmitSong: true,
  settings: DEFAULT_SETTINGS,
  hostDataVersions: { collections: 'v1', music: 'v1' },
};
const PLACING = makePhoneView({
  phoneHost: SHEET_VIEW,
  table: { turn: makeTurn({ playerId: 'Kasia' }) },
});

const revealedWith = (verdict: 'pending' | 'given' | 'none'): PlayingPlayerView => ({
  ...PLACING,
  table: {
    ...PLACING.table,
    turn: makeRevealedTurn({
      playerId: 'Kasia',
      reveal: makeReveal({
        turnId: 'turn-1',
        answer: {
          title: '',
          artist: '',
          mode: 'voice',
          verdict,
          tokenGranted: verdict === 'given',
        },
      }),
    }),
  },
});
const OPEN_VERDICT = revealedWith('pending');
const NEXT_TURN: PlayingPlayerView = {
  ...PLACING,
  phoneHost: { ...SHEET_VIEW, turnId: 'turn-2' },
};
const PAUSED: PlayingPlayerView = {
  ...OPEN_VERDICT,
  table: { ...OPEN_VERDICT.table, paused: true },
};

describe('the Verdict above the Host sheet', () => {
  const showModal = jest.spyOn(HTMLDialogElement.prototype, 'showModal');
  let screen: Mounted;

  beforeAll(() => Object.assign(globalThis, { fetch: fetchWithMusic(jest.fn()) }));

  beforeEach(() => {
    jest.mocked(postAction).mockReset().mockResolvedValue(null);
    showModal.mockClear();
    screen = mount(null);
  });
  afterAll(() => showModal.mockRestore());

  const show = (view: PlayingPlayerView): Promise<void> =>
    act(async () =>
      screen.rerender(
        <PhoneHostArea t={t} view={view} playerKey="key-1">
          <PlayerKeyContext.Provider value="key-1">
            <PhoneGame t={t} view={view} />
          </PlayerKeyContext.Provider>
        </PhoneHostArea>,
      ),
    );
  const click = (testId: string): Promise<void> => act(async () => screen.byTestId(testId)!.click());
  const hostWindow = (): HTMLElement | null => screen.byTestId('window-above-sheet');
  const clickInWindow = (testId: string): Promise<void> =>
    act(async () => hostWindow()!.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!.click());
  const topDialog = (): string | undefined => showModal.mock.contexts.at(-1)?.dataset.testid;

  const openSheetWith = async (buttons: string[]): Promise<void> => {
    await show(PLACING);
    await click('host-sheet-open');

    for (const button of buttons) {
      await click(button);
    }
  };

  it.each([
    { place: 'the sheet', buttons: [], dialogs: ['host-sheet'] },
    {
      place: 'Settings',
      buttons: ['host-sheet-settings'],
      dialogs: ['host-sheet', 'game-settings'],
    },
    {
      place: 'Players',
      buttons: ['host-sheet-players'],
      dialogs: ['host-sheet', 'players-dialog'],
    },
  ])('opens above $place, and leaves it open after the Verdict', async ({ buttons, dialogs }) => {
    await openSheetWith(buttons);
    await show(OPEN_VERDICT);

    expect(topDialog()).toBe('window-above-sheet');
    expect(hostWindow()?.textContent).toContain(t.verdictTitle('Kasia'));

    await clickInWindow('phone-verdict-give');
    expect(jest.mocked(postAction).mock.calls).toEqual([
      [
        '/api/player/phone-host/game/verdict',
        { accepted: true, turnId: 'turn-1' },
        { headers: { 'X-Player-Key': 'key-1' } },
      ],
    ]);
    await show(revealedWith('given'));

    expect([...screen.container.querySelectorAll('dialog')].map(({ dataset }) => dataset.testid)).toEqual(dialogs);
  });

  it('keeps a half typed time and the focus of its field', async () => {
    await openSheetWith(['host-sheet-settings']);
    const field = screen.byTestId<HTMLInputElement>('time-steal')!;
    act(() => field.focus());
    typeInto(field, '2');
    await show(OPEN_VERDICT);
    expect(hostWindow()?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.tagName).not.toBe('BUTTON');

    await show(revealedWith('none'));

    expect(field.value).toBe('2');
    expect(document.activeElement).toBe(field);
  });

  it.each([
    { name: 'when the TV gave the Verdict first', view: revealedWith('none') },
    { name: 'when the Turn is over', view: NEXT_TURN },
    { name: 'for a Pause', view: PAUSED },
  ])('closes by itself $name', async ({ view }) => {
    await openSheetWith([]);
    await show(OPEN_VERDICT);
    expect(hostWindow()).not.toBeNull();
    await show(view);

    expect(hostWindow()).toBeNull();
    expect(screen.byTestId('host-sheet')).not.toBeNull();
  });

  it('opens when the Answer came while the code of the sheet still loads', async () => {
    await show(PLACING);
    act(() => screen.byTestId('host-sheet-open')!.click());
    await show(OPEN_VERDICT);

    expect(topDialog()).toBe('window-above-sheet');
  });

  it('stays closed when the host opens the sheet over the Verdict, and opens again after an Undo of the Verdict', async () => {
    await show(OPEN_VERDICT);
    await click('host-sheet-open');
    expect(topDialog()).toBe('host-sheet');
    expect(hostWindow()).toBeNull();

    await show(revealedWith('given'));
    await show(OPEN_VERDICT);
    expect(topDialog()).toBe('window-above-sheet');
  });

  it('leaves the sheet and the Verdict under it when the host closes the window', async () => {
    await openSheetWith([]);
    await show(OPEN_VERDICT);
    await act(async () => void hostWindow()!.dispatchEvent(new Event('close')));

    expect(hostWindow()).toBeNull();
    expect(screen.byTestId('host-sheet')).not.toBeNull();
    expect(screen.byTestId('phone-verdict')).not.toBeNull();
  });

  describe('a refused Verdict', () => {
    let answer: (refused: GameProblem | null) => void = () => undefined;

    beforeEach(async () => {
      jest.useFakeTimers();
      jest.mocked(postAction).mockReturnValue(new Promise((resolve) => (answer = resolve)));
      await openSheetWith(['host-sheet-settings']);
      await show(OPEN_VERDICT);
      await clickInWindow('phone-verdict-give');
    });
    afterEach(() => void jest.useRealTimers());

    it('shows its reason on the open Verdict', async () => {
      await act(async () => answer('failed'));

      expect(hostWindow()?.querySelector('[role="alert"]')?.textContent).toBe(t.gameErrors.failed);
      expect(hostWindow()?.querySelector('[data-testid="phone-verdict-give"]')).toHaveProperty('disabled', false);
    });

    it('shows its reason above the sheet for 7 s when the Turn is over', async () => {
      await show(NEXT_TURN);
      expect(hostWindow()).toBeNull();
      await act(async () => answer('stale-turn'));

      expect(topDialog()).toBe('window-above-sheet');
      expect(hostWindow()?.querySelector('[role="alert"]')?.textContent).toBe(t.gameErrors['stale-turn']);

      await act(async () => jest.advanceTimersByTime(7_000));
      expect(hostWindow()).toBeNull();
      expect(screen.byTestId('game-settings')).not.toBeNull();
    });

    it('hides its reason when the host closes the window', async () => {
      await show(NEXT_TURN);
      await act(async () => answer('stale-turn'));
      await act(async () => void hostWindow()!.dispatchEvent(new Event('close')));

      expect(hostWindow()).toBeNull();
      expect(screen.byTestId('verdict-problem')).toBeNull();
    });
  });
});
