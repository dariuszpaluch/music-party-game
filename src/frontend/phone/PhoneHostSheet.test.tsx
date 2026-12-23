/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { DEFAULT_SETTINGS, type HostSheetView, type PublicPlayer, type TableView } from '../../shared/game';
import { UndoButton } from '../hostControls/UndoButton';
import { DICTIONARY } from '../shared/i18n';
import { PhoneHostSheet } from './PhoneHostSheet';

const t = DICTIONARY.en;
const OLA: PublicPlayer = {
  id: 'ola',
  name: 'Ola',
  color: '#33c0e4',
  avatar: 'avatar-1',
  phone: true,
  tokens: 2,
  timeline: [],
  stats: { steals: 0, right: 0 },
};
const TABLE: TableView = {
  paused: false,
  turnSkip: [],
  round: 1,
  target: 10,
  order: ['ola'],
  collections: [],
  turn: {
    playerId: 'ola',
    cardKey: 'card-1',
    step: 'placing',
    position: null,
    confirmedSelection: null,
    selection: null,
    steal: null,
    clock: null,
    ask: null,
    reveal: null,
  },
  trade: null,
  lastRound: false,
  tieBreak: null,
};
const SHEET_VIEW: HostSheetView = {
  turnId: 'turn-1',
  undo: { move: 'trade', player: 'Ola', depth: 1 },
  next: null,
  settings: { ...DEFAULT_SETTINGS, phoneHost: 'ola' },
};
const fetchMock = jest.fn();
const onClose = jest.fn();
let container: HTMLDivElement;
let root: Root;

const byTestId = (testId: string): HTMLElement | null => container.querySelector(`[data-testid="${testId}"]`);
const click = (testId: string): Promise<void> => act(async () => byTestId(testId)!.click());

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, fetch: fetchMock });

  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
});
beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({ ok: true });
  onClose.mockReset();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const openSheet = (): void =>
  act(() =>
    root.render(
      <PhoneHostSheet t={t} table={TABLE} players={[OLA]} sheetView={SHEET_VIEW} playerKey="key-1" onClose={onClose} />,
    ),
  );

const sent = (): unknown[] =>
  fetchMock.mock.calls.map(([url, { method, headers }]: [string, RequestInit]) => [
    method,
    url,
    (headers as Record<string, string>)['X-Player-Key'],
  ]);

describe('PhoneHostSheet', () => {
  it('sends the Undo as the Phone host, in the language of the phone, and closes after it', async () => {
    openSheet();
    await click('undo');
    expect(byTestId('confirm-dialog')?.querySelector('h2')?.textContent).toBe(t.undoQuestion('trade', 'Ola'));
    await click('confirm-yes');

    expect(sent()).toEqual([['POST', '/api/player/phone-host/game/undo', 'key-1']]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open and shows the refusal of an Undo', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'nothing-to-undo' }) });
    openSheet();
    await click('undo');
    await click('confirm-yes');

    expect(byTestId('host-sheet-problem')?.textContent).toBe(t.gameErrors['nothing-to-undo']);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('removes a player as the Phone host in the Players window, and the sheet stays open', async () => {
    openSheet();
    await click('host-sheet-players');
    await click('remove-player');
    await click('confirm-yes');

    expect(sent()).toEqual([['DELETE', '/api/player/phone-host/players/ola', 'key-1']]);
    expect(byTestId('players-dialog')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('has Settings with no music, no Song list, no language and no choice of the Phone host', async () => {
    openSheet();
    await click('host-sheet-settings');
    const settings = byTestId('game-settings')!;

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
      t.gameSettingsClose,
    ]);
  });
});

describe('a host control on a screen that does not say who sends', () => {
  it('throws at once', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const action = { sending: false, problem: null, run: () => null, clear: () => undefined };

    expect(() => act(() => root.render(<UndoButton undo={null} action={action} />))).toThrow('it has no sender');
    consoleError.mockRestore();
  });
});
