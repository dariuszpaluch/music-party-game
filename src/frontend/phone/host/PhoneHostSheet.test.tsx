/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DEFAULT_SETTINGS, type PlayingHostSheetView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { fetchWithMusic } from '../../testing/fetchWithMusic';
import { mount, type Mounted, typeInto } from '../../testing/mount';
import {
  makePhoneView,
  makePlayer,
  makeReveal,
  makeRevealedTurn,
  makeTable,
  makeTurn,
} from '../../testing/viewFixtures';
import { PhoneHostArea } from './PhoneHostArea';
import { PhoneHostButton } from './PhoneHostButton';

const t = DICTIONARY.en;
const OLA = makePlayer({ id: 'ola', name: 'Ola' });
const TABLE = makeTable({ order: ['ola'], turn: makeTurn({ playerId: 'ola' }) });
const SHEET_VIEW: PlayingHostSheetView = {
  turnId: 'turn-1',
  undo: { move: 'trade', player: 'Ola', depth: 1 },
  next: { kind: 'turn', playerId: 'ola' },
  canOmitSong: true,
  settings: { ...DEFAULT_SETTINGS, phoneHost: 'ola' },
  hostDataVersions: { collections: 'v1', music: 'v1' },
};
const fetchMock = jest.fn();
let screen: Mounted;

const click = (testId: string): Promise<void> => act(async () => screen.byTestId(testId)!.click());

beforeAll(() => Object.assign(globalThis, { fetch: fetchWithMusic(fetchMock) }));
beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({ ok: true });
  screen = mount(null);
});

const show = (sheetView = SHEET_VIEW, table = TABLE): void =>
  screen.rerender(
    <PhoneHostArea t={t} view={makePhoneView({ me: OLA, others: [], table, phoneHost: sheetView })} playerKey="key-1">
      <PhoneHostButton />
    </PhoneHostArea>,
  );

const openSheet = async (): Promise<void> => {
  show();
  await click('host-sheet-open');
};

const isSheetOpen = (): boolean => screen.byTestId('host-sheet') !== null;

const sent = (): unknown[] =>
  fetchMock.mock.calls.map(([url, { method, headers }]: [string, RequestInit]) => [
    method,
    url,
    (headers as Record<string, string>)['X-Player-Key'],
  ]);

describe('PhoneHostSheet', () => {
  it('sends the Undo as the Phone host, in the language of the phone, and closes after it', async () => {
    await openSheet();
    await click('undo');
    expect(screen.byTestId('confirm-dialog')?.querySelector('h2')?.textContent).toBe(t.undoQuestion('trade', 'Ola'));
    await click('confirm-yes');

    expect(sent()).toEqual([['POST', '/api/player/phone-host/game/undo', 'key-1']]);
    expect(isSheetOpen()).toBe(false);
  });

  it('after the Reveal, gives the Token to a player who did not say TAK, and closes', async () => {
    const revealedWith = (verdict: 'none' | 'given' | 'pending') =>
      makeTable({
        order: ['ola'],
        turn: makeRevealedTurn({
          playerId: 'ola',
          reveal: makeReveal({
            answer: { title: '', artist: '', mode: 'type', verdict, tokenGranted: verdict === 'given' },
          }),
        }),
      });

    await openSheet();

    for (const table of [TABLE, revealedWith('given'), revealedWith('pending')]) {
      show(SHEET_VIEW, table);
      expect(screen.byTestId('host-sheet-accept')).toBeNull();
    }

    show(SHEET_VIEW, revealedWith('none'));
    await click('host-sheet-accept');

    expect(sent()).toEqual([['POST', '/api/player/phone-host/game/verdict', 'key-1']]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ accepted: true, turnId: 'turn-1' });
    expect(isSheetOpen()).toBe(false);
  });

  it('stays open and shows the refusal of an Undo', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'nothing-to-undo' }) });
    await openSheet();
    await click('undo');
    await click('confirm-yes');

    expect(screen.byTestId('host-sheet-problem')?.textContent).toBe(t.gameErrors['nothing-to-undo']);
    expect(isSheetOpen()).toBe(true);
  });

  it('removes a player as the Phone host in the Players window, and the sheet stays open', async () => {
    await openSheet();
    await click('host-sheet-players');
    await click('remove-player');
    await click('confirm-yes');

    expect(sent()).toEqual([['DELETE', '/api/player/phone-host/players/ola', 'key-1']]);
    expect(screen.byTestId('players-dialog')).toBeNull();
    expect(isSheetOpen()).toBe(true);
  });

  it('sends a typed time 400 ms after the last key, also when a new view comes', async () => {
    jest.useFakeTimers();

    try {
      await openSheet();
      await click('host-sheet-settings');
      typeInto(screen.byTestId<HTMLInputElement>('time-steal')!, '25');
      show({ ...SHEET_VIEW, settings: { ...SHEET_VIEW.settings } });
      await act(async () => jest.advanceTimersByTime(399));

      expect(sent()).toEqual([]);

      await act(async () => jest.advanceTimersByTime(1));

      expect(sent()).toEqual([['POST', '/api/player/phone-host/game/settings', 'key-1']]);
      expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify({ times: { steal: 25 } }));
    } finally {
      jest.useRealTimers();
    }
  });

  it('sends a moved slider and a typed time when the Settings window closes before the wait ends', async () => {
    await openSheet();
    await click('host-sheet-settings');
    typeInto(screen.byTestId<HTMLInputElement>('song-start')!, '45');
    typeInto(screen.byTestId<HTMLInputElement>('time-steal')!, '25');
    expect(sent()).toEqual([]);

    await click('settings-close');

    expect(fetchMock.mock.calls.map(([, { body }]) => JSON.parse(body))).toEqual([
      { songStart: 45 },
      { times: { steal: 25 } },
    ]);
  });

  it('does not send an invalid time, and the field goes back to the saved value on blur', async () => {
    await openSheet();
    await click('host-sheet-settings');
    const field = screen.byTestId<HTMLInputElement>('time-steal')!;
    typeInto(field, '25');
    typeInto(field, '2');
    await act(async () => void field.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));

    expect(field.value).toBe(String(DEFAULT_SETTINGS.times.steal));
    await click('settings-close');
    expect(sent()).toEqual([]);
  });

  it('has Settings with no music, no Song list, no language and no choice of the Phone host', async () => {
    await openSheet();
    await click('host-sheet-settings');
    const settings = screen.byTestId('game-settings')!;

    expect(settings.querySelector('h2')?.textContent).toBe(t.settings);
    expect([...settings.querySelectorAll('input, select')].map(({ id }) => id)).toEqual([
      'song-start',
      'time-selection',
      'time-answerVoice',
      'time-answerType',
      'time-steal',
      'time-thiefSelection',
      'time-autoAdvance',
    ]);
    expect([...settings.querySelectorAll('button')].map(({ textContent }) => textContent)).toEqual([
      t.answerModes.type,
      t.answerModes.voice,
      t.endGame,
      t.gameSettingsClose,
    ]);
  });
});
