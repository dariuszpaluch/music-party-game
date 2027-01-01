/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import {
  DEFAULT_SETTINGS,
  type PlayingHostSheetView,
  type PlayingPlayerView,
  type PlacingTurnView,
  type RevealView,
  type Spends,
  type StealingTurnView,
  type TableView,
  type TurnView,
} from '../../shared/game';
import { DICTIONARY, type Dictionary, type GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { fetchWithMusic } from '../testing/fetchWithMusic';
import { mount, type Mounted, typeInto } from '../testing/mount';
import {
  makePhoneView,
  makePlayer,
  makeReveal,
  makeRevealedTurn,
  makeStealingTurn,
  makeTimeline,
  makeTurn,
  makeUnansweredReveal,
} from '../testing/viewFixtures';
import { PhoneHostArea } from './host/PhoneHostArea';
import { PhoneGame } from './PhoneGame';
import { PlayerKeyContext } from './usePlayerActions';

jest.mock('../shared/postAction', () => ({ postAction: jest.fn(async () => null) }));

const t = DICTIONARY.pl;

const TIMELINE = makeTimeline([1990]);
const SELECTING = makeTurn({
  playerId: 'Kasia',
  cardKey: 'card-1',
  clock: { name: 'selection', remainingMs: 42_000, frozen: false, durationMs: 60_000 },
});
const STEAL_OPEN = makeStealingTurn();

const PHONE_HOST: PlayingHostSheetView = {
  turnId: 'turn-1',
  undo: { move: 'answer', player: 'Kasia', depth: 1 },
  next: { kind: 'turn', playerId: 'Ola' },
  canOmitSong: true,
  settings: DEFAULT_SETTINGS,
  hostDataVersions: { collections: 'v1', music: 'v1' },
};

const NO_SPENDS: Spends = { canSkipSong: false, canTrade: false, canSteal: false };
const TRADE = { canTrade: true };
const SKIP = { canSkipSong: true };

const gameView = (turn: TurnView, spends: Partial<Spends> = {}, table: Partial<TableView> = {}): PlayingPlayerView =>
  makePhoneView({
    answerMode: 'voice',
    answerMs: 10_000,
    me: { id: 'Ola', tokens: 2, timeline: TIMELINE, ...NO_SPENDS, ...spends },
    others: [makePlayer({ id: 'Kasia', tokens: 2, timeline: TIMELINE })],
    table: { turn, ...table },
    phoneHost: null,
  });

describe('PhoneGame frame', () => {
  let screen: Mounted;
  const byId = (id: string) => screen.byTestId(id);
  const show = (view: PlayingPlayerView, texts: Dictionary = t): void =>
    screen.rerender(
      <PhoneHostArea t={texts} view={view} playerKey="x">
        <PlayerKeyContext.Provider value="x">
          <PhoneGame t={texts} view={view} />
        </PlayerKeyContext.Provider>
      </PhoneHostArea>,
    );
  const sentMoves = () =>
    jest
      .mocked(postAction)
      .mock.calls.filter(([url]) => !url.startsWith('/api/player/phone-host'))
      .map(([url, data, options]) => [url, data, options?.headers]);
  const move = (address: string, data: object = {}) => [`/api/player/${address}`, data, { 'X-Player-Key': 'x' }];

  beforeAll(() => Object.assign(globalThis, { fetch: fetchWithMusic(jest.fn()) }));

  beforeEach(() => {
    screen = mount(null);
    jest.mocked(postAction).mockClear();
  });

  describe('the Verdict of the Phone host', () => {
    const REVEAL = makeReveal({
      turnId: 'turn-1',
      card: { title: 'Baśka', artist: 'Wilki', year: 1992 },
      outcome: 'right',
      answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
    });
    const revealedFor = (playerId: string): PlayingPlayerView => ({
      ...gameView(makeRevealedTurn({ playerId, reveal: REVEAL })),
      phoneHost: PHONE_HOST,
    });

    it('shows the right Answer and sends "Dobrze · +1 żeton" or "Źle" for the Turn', async () => {
      show(revealedFor('Kasia'));

      expect(byId('phone-verdict')?.textContent).toContain(t.verdictTitle('Kasia'));
      expect(byId('phone-verdict-right-answer')?.textContent).toContain('Baśka');
      expect(byId('phone-verdict-right-answer')?.textContent).toContain('Wilki · 1992');
      expect(byId('phone-verdict-give')?.textContent).toBe('Dobrze · +1 żeton');
      expect(byId('phone-verdict-no')?.textContent).toBe('Źle');

      await act(async () => byId('phone-verdict-give')?.click());

      expect(postAction).toHaveBeenCalledWith(
        '/api/player/phone-host/game/verdict',
        { accepted: true, turnId: 'turn-1' },
        { headers: { 'X-Player-Key': 'x' } },
      );
    });

    it('in my own Turn speaks to me with no grammatical gender', () => {
      show(revealedFor('Ola'));

      expect(byId('phone-verdict')?.textContent).toContain(t.verdictTitleOwn);
      expect(byId('phone-verdict')?.textContent).not.toMatch(/łaś|łeś|sama|sam\b/);
      expect(byId('phone-verdict-no')).not.toBeNull();
    });
  });

  describe('a Verdict on its way from the Phone host', () => {
    const REVEAL = makeReveal({
      turnId: 'turn-1',
      outcome: 'right',
      answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
    });
    const revealed: PlayingPlayerView = {
      ...gameView(makeRevealedTurn({ reveal: REVEAL })),
      phoneHost: PHONE_HOST,
    };
    const nextTurn: PlayingPlayerView = { ...gameView({ ...SELECTING, cardKey: 'card-2' }), phoneHost: PHONE_HOST };
    const answers: Record<string, (refused: GameProblem | null) => void> = {};
    const answerVerdict = (refused: GameProblem | null): void => answers.verdict(refused);
    const verdicts = () => jest.mocked(postAction).mock.calls.filter(([url]) => url.endsWith('/verdict'));

    beforeEach(() => {
      jest
        .mocked(postAction)
        .mockImplementation((url) => new Promise((resolve) => (answers[url.split('/').at(-1) ?? ''] = resolve)));
    });
    afterEach(() => void jest.mocked(postAction).mockImplementation(async () => null));

    it('works while Next still runs in the Host sheet', async () => {
      show(revealed);
      await act(async () => byId('host-sheet-open')?.click());
      act(() => byId('next-turn')?.click());
      act(() => byId('host-sheet')?.dispatchEvent(new Event('close')));

      act(() => byId('phone-verdict-give')?.click());

      expect(answers.next).toBeDefined();
      expect(verdicts().map(([, data]) => data)).toEqual([{ accepted: true, turnId: 'turn-1' }]);
      await act(async () => {
        answers.next(null);
        answerVerdict(null);
      });
    });

    it('sends one Verdict for a double click, and Next in the Host sheet waits for the answer', async () => {
      show(revealed);
      act(() => {
        byId('phone-verdict-give')?.click();
        byId('phone-verdict-give')?.click();
      });
      await act(async () => byId('host-sheet-open')?.click());

      expect(verdicts()).toHaveLength(1);
      expect(byId('next-turn')).toHaveProperty('disabled', true);

      await act(async () => answerVerdict(null));

      expect(byId('next-turn')).toHaveProperty('disabled', false);
    });

    it('shows for 7 s why the server refused it, when the TV went to the next Turn first', async () => {
      jest.useFakeTimers();

      try {
        show(revealed);
        act(() => byId('phone-verdict-give')?.click());
        show(nextTurn);
        await act(async () => answerVerdict('stale-turn'));

        expect(byId('verdict-problem')?.textContent).toBe(t.gameErrors['stale-turn']);

        await act(async () => jest.advanceTimersByTime(6_999));
        expect(byId('verdict-problem')).not.toBeNull();

        await act(async () => jest.advanceTimersByTime(1));
        expect(byId('verdict-problem')).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps the reason on the open Verdict, so the host can try again', async () => {
      jest.useFakeTimers();

      try {
        show(revealed);
        act(() => byId('phone-verdict-give')?.click());
        await act(async () => answerVerdict('failed'));
        await act(async () => jest.advanceTimersByTime(60_000));

        expect(byId('phone-verdict')?.textContent).toContain(t.gameErrors.failed);
        expect(byId('phone-verdict-give')).toHaveProperty('disabled', false);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('the Host sheet of the Phone host', () => {
    const KEY = { headers: { 'X-Player-Key': 'x' } };
    const REVEAL = makeReveal({
      outcome: 'right',
      answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
    });
    const asPhoneHost = (view: PlayingPlayerView): PlayingPlayerView => ({ ...view, phoneHost: PHONE_HOST });

    const openSheet = async (view: PlayingPlayerView): Promise<void> => {
      show(asPhoneHost(view));
      await act(async () => byId('host-sheet-open')?.click());
    };

    const flush = () => act(async () => undefined);

    it('has the Host button only on the phone of the Phone host', () => {
      show(gameView(SELECTING));
      expect(byId('host-sheet-open')).toBeNull();

      show(asPhoneHost(gameView(SELECTING)));
      expect(byId('host-sheet-open')?.textContent).toBe('Host');
    });

    it('closes the open sheet when the TV takes the role away, and keeps it closed when the role comes back', async () => {
      await openSheet(gameView(SELECTING));
      expect(byId('host-sheet')).not.toBeNull();

      show(gameView(SELECTING));
      show(asPhoneHost(gameView(SELECTING)));

      expect(byId('host-sheet')).toBeNull();
    });

    it('shows the host actions of the TV, and Next is locked before the reveal', async () => {
      await openSheet(gameView(SELECTING));

      const sheet = byId('host-sheet')!;
      expect(sheet.textContent).toContain(t.pause);
      expect(sheet.textContent).toContain(t.undo);
      expect(sheet.textContent).toContain(t.omitSong);
      expect(sheet.textContent).toContain(t.playersButton);
      expect(sheet.textContent).toContain(t.settings);
      expect(byId('next-turn')).toHaveProperty('disabled', true);
      expect(byId('their-turn')).not.toBeNull();
    });

    const CHANGE_BUTTONS = ['undo', 'omit-song'];

    const buttonLocks = (view: PlayingPlayerView, phoneHost: Partial<PlayingHostSheetView> = {}): unknown[] => {
      show({ ...view, phoneHost: { ...PHONE_HOST, ...phoneHost } });

      return CHANGE_BUTTONS.map((id) => byId(id) && (byId(id) as HTMLButtonElement).disabled);
    };

    it('keeps Undo and Omit song in their place, locked while they are blocked', async () => {
      await openSheet(gameView(SELECTING));

      expect(buttonLocks(gameView(SELECTING))).toEqual([false, false]);
      expect(buttonLocks(gameView(SELECTING, {}, { paused: true }), { canOmitSong: false })).toEqual([true, true]);
      expect(buttonLocks(gameView(SELECTING), { canOmitSong: false })).toEqual([false, true]);
      expect(buttonLocks(gameView(STEAL_OPEN))).toEqual([false, false]);
    });

    it('sends Pause with the Player key and closes the sheet; the game screen stays', async () => {
      await openSheet(gameView(SELECTING));

      act(() => byId('pause-toggle')?.click());
      await flush();

      expect(postAction).toHaveBeenCalledWith('/api/player/phone-host/game/pause', {}, KEY);
      expect(byId('host-sheet')).toBeNull();
      expect(byId('their-turn')).not.toBeNull();
    });

    it('sends Next for the shown Turn after the reveal, also while a Verdict waits; locked during a Pause and with nobody left', async () => {
      const revealed = gameView(makeRevealedTurn({ reveal: REVEAL }));
      await openSheet({ ...revealed, table: { ...revealed.table, paused: true } });
      expect(byId('next-turn')).toHaveProperty('disabled', true);
      expect(byId('pause-toggle')?.textContent).toBe(t.resume);

      show({ ...revealed, phoneHost: { ...PHONE_HOST, next: { kind: 'nobody' } } });
      expect(byId('next-turn')).toHaveProperty('disabled', true);

      show(asPhoneHost(revealed));
      expect(byId('next-turn')?.textContent).toContain(t.nextPlayer('Ola'));
      act(() => byId('next-turn')?.click());
      await flush();

      expect(postAction).toHaveBeenCalledWith('/api/player/phone-host/game/next', { turnId: 'turn-1' }, KEY);
      expect(byId('host-sheet')).toBeNull();
    });

    it('opens the Settings window without the choice of the Phone host, and sends a change with the Player key', async () => {
      await openSheet(gameView(SELECTING));
      act(() => byId('host-sheet-settings')?.click());

      expect(byId('phone-host')).toBeNull();
      expect(byId('time-selection')).not.toBeNull();
      act(() => screen.container.querySelector<HTMLElement>('[role="radio"][aria-checked="false"]')?.click());

      expect(postAction).toHaveBeenCalledWith('/api/player/phone-host/game/settings', { answerMode: 'voice' }, KEY);
    });

    it('opens the Players window', async () => {
      await openSheet(gameView(SELECTING));
      act(() => byId('host-sheet-players')?.click());

      expect(screen.container.querySelectorAll('[data-testid="dialog-player"]')).toHaveLength(2);
    });
  });

  it('shows "me" on top and the wait screen on another turn, with no trade when the view does not allow it', () => {
    show(gameView(SELECTING));

    expect(byId('me-bar')).not.toBeNull();
    expect(byId('their-turn')?.textContent).toContain('Teraz gra Kasia');
    expect(byId('trade')).toBeNull();
  });

  it('asks NIE / TAK before a trade, and NIE goes back to the wait screen', () => {
    show(gameView(SELECTING, TRADE));
    act(() => byId('trade')?.click());

    expect(byId('ask')?.textContent).toContain(t.tradeAsk);
    expect(byId('their-turn')).toBeNull();
    expect(byId('trade')).toBeNull();

    act(() => byId('ask-no')?.click());

    expect(byId('ask')).toBeNull();
    expect(byId('their-turn')).not.toBeNull();
  });

  it('shows trade in the Steal window of another player, and not in mine', () => {
    show(gameView(STEAL_OPEN, TRADE));

    expect(byId('trade')).not.toBeNull();

    show(gameView({ ...STEAL_OPEN, playerId: 'Ola' }));

    expect(byId('trade')).toBeNull();
  });

  describe('the Trade after the reveal of my own Turn', () => {
    const openVerdict = makeReveal({
      outcome: 'right',
      answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
    });

    it.each<{ name: string; screen: string; reveal: RevealView; phoneHost?: PlayingHostSheetView }>([
      { name: 'right', screen: 'good', reveal: makeReveal() },
      { name: 'wrong', screen: 'bad', reveal: makeReveal({ outcome: 'wrong' }) },
      {
        name: 'stolen',
        screen: 'bad',
        reveal: makeReveal({ outcome: 'wrong', stolenBy: 'Kasia', steals: [{ playerId: 'Kasia', position: 0 }] }),
      },
      { name: 'time over', screen: 'bad', reveal: makeUnansweredReveal() },
      { name: 'an open Verdict', screen: 'good', reveal: openVerdict },
      { name: 'my open Verdict as the Phone host', screen: 'verdict', reveal: openVerdict, phoneHost: PHONE_HOST },
    ])('shows trade under the result and asks before it: $name', ({ screen, reveal, phoneHost = null }) => {
      show({ ...gameView(makeRevealedTurn({ playerId: 'Ola', reveal }), TRADE), phoneHost });

      expect(byId('phone-game')?.dataset.screen).toBe(screen);
      act(() => byId('trade')?.click());

      expect(byId('ask')?.textContent).toContain(t.tradeAsk);
    });
  });

  it('a pause shows one screen under "me" with nothing to tap, and the trade question comes back after it', () => {
    show(gameView(SELECTING, TRADE));
    act(() => byId('trade')?.click());
    show(gameView(SELECTING, {}, { paused: true }));

    expect(byId('phone-paused')?.textContent).toContain('Gra wstrzymana');
    expect(byId('phone-paused')?.textContent).toContain('Host wstrzymał grę.');
    expect([...screen.container.querySelectorAll('button')].map((b) => b.dataset.testid)).toEqual(['me-bar']);

    show(gameView(SELECTING, TRADE));

    expect(byId('ask')).not.toBeNull();
  });

  it('drops an open trade question when the turn moves on, so it does not pop up again on the next wait screen', () => {
    show(gameView(SELECTING, TRADE));
    act(() => byId('trade')?.click());
    show(gameView(STEAL_OPEN, TRADE));
    show(gameView(makeRevealedTurn(), TRADE));

    expect(byId('ask')).toBeNull();
  });

  it('opens my timeline from "me", and closes it when the steal window opens, so "Kradnę!" is not hidden', () => {
    show(gameView(SELECTING));
    act(() => byId('me-bar')?.click());
    expect(byId('my-timeline-sheet')).not.toBeNull();

    show(gameView(STEAL_OPEN));

    expect(byId('my-timeline-sheet')).toBeNull();
  });

  describe('as the thief', () => {
    const THIEF_SELECTING: StealingTurnView = {
      ...STEAL_OPEN,
      steal: { ...STEAL_OPEN.steal, thief: { playerId: 'Ola', selecting: true, selection: null } },
    };

    it('does not let "me" open the timeline over "Kradnę!" or my Selection as the thief', () => {
      for (const turn of [STEAL_OPEN, THIEF_SELECTING]) {
        show(gameView(turn));
        act(() => byId('me-bar')?.click());

        expect(byId('my-timeline-sheet')).toBeNull();
        expect(byId('me-bar')?.hasAttribute('disabled')).toBe(true);
      }
    });

    const selected = (selection: number | null, turn: Partial<StealingTurnView> = {}): TurnView => ({
      ...THIEF_SELECTING,
      steal: { ...THIEF_SELECTING.steal, thief: { playerId: 'Ola', selecting: true, selection } },
      ...turn,
    });
    const isPressed = (id: string) => byId(id)?.getAttribute('aria-pressed') === 'true';
    const canConfirm = () => !byId('steal-confirm')?.hasAttribute('disabled');

    it('sends each tap and shows it at once', async () => {
      show(gameView(THIEF_SELECTING));
      expect(canConfirm()).toBe(false);
      act(() => byId('steal-position-0')?.click());

      expect(isPressed('steal-position-0')).toBe(true);
      expect(canConfirm()).toBe(true);
      expect(sentMoves()).toEqual([move('steal/select', { position: 0 })]);
      await act(async () => undefined);
    });

    it('shows my Selection of the view after a reload and after a pause, and confirms it', async () => {
      show(gameView(selected(0)));
      expect(isPressed('steal-position-0')).toBe(true);
      show(gameView(selected(0), {}, { paused: true }));
      expect(byId('steal-position-0')).toBeNull();

      show(gameView(selected(0)));
      expect(isPressed('steal-position-0')).toBe(true);
      await act(async () => byId('steal-confirm')?.click());

      expect(sentMoves()).toEqual([move('steal', { position: 0 })]);
    });

    it.each(['failed', 'paused'] as const)(
      'keeps my Selection and shows the problem after "%s", and I can confirm it again',
      async (problem) => {
        jest.mocked(postAction).mockResolvedValueOnce(problem);
        show(gameView(selected(0)));
        await act(async () => byId('steal-confirm')?.click());

        expect(isPressed('steal-position-0')).toBe(true);
        expect(byId('steal-problem')?.textContent).toBe(t.gameErrors[problem]);

        await act(async () => byId('steal-confirm')?.click());

        const confirmSteal = move('steal', { position: 0 });
        expect(sentMoves()).toEqual([confirmSteal, confirmSteal]);
        expect(byId('steal-problem')).toBeNull();
      },
    );

    it.each(['already-stole', 'not-stealing'] as const)(
      'shows no problem for a tap that comes after my Confirmed selection ("%s")',
      async (problem) => {
        jest.mocked(postAction).mockResolvedValueOnce(problem);
        show(gameView(THIEF_SELECTING));
        await act(async () => byId('steal-position-0')?.click());

        expect(byId('steal-problem')).toBeNull();
      },
    );

    it.each([
      ['with another Card', { cardKey: 'card-2' }],
      ['with another Confirmed selection of the active player', { position: 0 }],
    ])('forgets my last tap in a Steal %s', async (_case, turn) => {
      show(gameView(THIEF_SELECTING));
      await act(async () => byId('steal-position-0')?.click());
      expect(isPressed('steal-position-0')).toBe(true);
      show(gameView(selected(null, turn)));

      expect(screen.container.querySelector('[aria-pressed="true"]')).toBeNull();
      expect(canConfirm()).toBe(false);
    });

    const MY_STEAL = [{ playerId: 'Ola', position: 0 }];

    it.each<[string, TurnView]>([
      ['the Steal window', { ...STEAL_OPEN, steal: { ...STEAL_OPEN.steal, confirmedSelections: MY_STEAL } }],
      ['the Reveal', makeRevealedTurn({ reveal: makeReveal({ steals: MY_STEAL }) })],
    ])('has no Selection after an Undo when only %s showed that my Steal was accepted', async (_place, accepted) => {
      jest.mocked(postAction).mockResolvedValueOnce('failed');
      show(gameView(THIEF_SELECTING));
      act(() => byId('steal-position-0')?.click());
      await act(async () => byId('steal-confirm')?.click());
      show(gameView(accepted));
      show(gameView(THIEF_SELECTING));

      expect(byId('steal-position-0')?.getAttribute('aria-pressed')).toBe('false');
      expect(byId('steal-confirm')?.hasAttribute('disabled')).toBe(true);
    });

    it('starts with no Selection when the same player has another Card in the same Round', () => {
      show(gameView(THIEF_SELECTING));
      act(() => byId('steal-position-0')?.click());
      show(gameView({ ...SELECTING, cardKey: 'card-2' }));
      show(gameView({ ...THIEF_SELECTING, cardKey: 'card-2' }));

      expect(byId('steal-position-0')?.getAttribute('aria-pressed')).toBe('false');
      expect(byId('steal-confirm')?.hasAttribute('disabled')).toBe(true);
    });

    it('drops my Selection when the active player confirms that Position after an Undo', () => {
      show(gameView(THIEF_SELECTING));
      act(() => byId('steal-position-0')?.click());
      show(gameView(SELECTING));
      show(gameView({ ...THIEF_SELECTING, position: 0 }));

      expect(byId('steal-position-confirmed')).not.toBeNull();
      expect(byId('steal-position-1')?.getAttribute('aria-pressed')).toBe('false');
      expect(byId('steal-confirm')?.hasAttribute('disabled')).toBe(true);
    });
  });

  it('shows one result screen after the reveal of another player', () => {
    const reveal = makeReveal({ card: { title: 'Baśka', artist: 'Wilki', year: 1992 }, outcome: 'right' });
    show(gameView(makeRevealedTurn({ reveal }), TRADE));

    expect(screen.container.querySelector('[data-screen="reveal"]')).not.toBeNull();
    expect(byId('phone-result')?.textContent).toContain(t.resultKept('Kasia'));
    expect(byId('phone-card')?.textContent).toContain('Baśka');
  });

  it('shows the Turn skip and the last round as a line under "me"', () => {
    show(gameView(SELECTING, {}, { turnSkip: ['Ola'], lastRound: true }));

    expect(byId('turn-skip-banner')?.textContent).toBe(t.turnSkipTitle);
    expect(byId('phone-last-round')?.textContent).toBe(t.lastRound);
    expect(byId('their-turn')).not.toBeNull();
  });

  describe('my Selection', () => {
    const mine: PlacingTurnView = { ...SELECTING, playerId: 'Ola' };

    it('shows the question with its ring, the positions, "Zatwierdź" off until there is a Selection, and the skip line', () => {
      show(gameView(mine, SKIP));

      expect(byId('my-turn')?.textContent).toContain(t.whereFitsSong);
      expect(byId('my-turn')?.textContent).toContain(t.selectionSub);
      expect(byId('selection-clock')).not.toBeNull();
      expect(byId('position-0')).not.toBeNull();
      expect(byId('position-1')?.textContent).toBe(t.positionHere);
      expect(byId('confirm-selection')?.hasAttribute('disabled')).toBe(true);
      expect(byId('skip')?.hasAttribute('disabled')).toBe(false);
    });

    it('has no Position between two Cards of the same year, and keeps the others in order with their numbers', () => {
      const view = gameView(mine);
      show({ ...view, me: { ...view.me, timeline: makeTimeline([1987, 1988, 1988, 2008]) } });
      const buttons = [...(byId('selection-timeline')?.querySelectorAll('button') ?? [])];

      expect(buttons.map((button) => [button.dataset.testid, button.getAttribute('aria-label')])).toEqual([
        ['position-0', 'Przed 1987'],
        ['position-1', 'Między 1987 a 1988'],
        ['position-3', 'Między 1988 a 2008'],
        ['position-4', 'Po 2008'],
      ]);
    });

    it.each([
      ['pl', 'Pomiń', 'Pomiń piosenkę za 1 żeton', '1 z 1 żetonów'],
      ['en', 'Skip', 'Skip the song for 1 token', '1 of 1 tokens'],
    ] as const)('shows a short skip button with one Token, and reads its price out (%s)', (lang, text, name, token) => {
      show(gameView(mine, SKIP), DICTIONARY[lang]);
      const skip = byId('skip');

      expect(skip?.textContent).toBe(text);
      expect(skip?.getAttribute('aria-label')).toBe(name);
      expect(skip?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(token);
    });

    it('has the skip line off when the view does not allow a skip', () => {
      show(gameView(mine, NO_SPENDS));

      expect(byId('skip')?.hasAttribute('disabled')).toBe(true);
    });

    it('asks NIE / TAK before a skip, and NIE goes back to the Selection with the Selection kept', () => {
      show({ ...gameView(mine, SKIP), selection: 1 });
      act(() => byId('skip')?.click());

      expect(byId('ask')?.textContent).toContain(t.skipAsk);
      expect(byId('ask')?.textContent).toContain(t.skipChip);
      expect(byId('selection-timeline')).toBeNull();

      act(() => byId('ask-no')?.click());

      expect(byId('ask')).toBeNull();
      expect(byId('position-1')?.getAttribute('aria-pressed')).toBe('true');
      expect(byId('confirm-selection')?.hasAttribute('disabled')).toBe(false);
    });

    it('sends my Confirmed selection once on a double tap', () => {
      jest.mocked(postAction).mockReturnValueOnce(new Promise(() => undefined));
      show({ ...gameView(mine, SKIP), selection: 1 });
      act(() => byId('confirm-selection')?.click());
      act(() => byId('confirm-selection')?.click());

      expect(sentMoves()).toEqual([move('confirm', { position: 1 })]);
    });

    describe('while a request is on its way', () => {
      type Answer = Awaited<ReturnType<typeof postAction>>;
      let answers: ((answer: Answer) => void)[];
      const tap = (...ids: string[]) => ids.forEach((id) => act(() => byId(id)?.click()));
      const answer = (index: number, problem: Answer = null) => act(async () => answers[index](problem));
      const selected = () => screen.container.querySelector<HTMLElement>('[aria-pressed="true"]')?.dataset.testid;
      const viewWith = (selection: number | null, turn: TurnView = mine) => ({ ...gameView(turn, SKIP), selection });

      beforeEach(() => {
        answers = [];
        jest.mocked(postAction).mockImplementation(
          (_url, _data, options) =>
            new Promise((resolve) => {
              answers.push(resolve);
              options?.signal?.addEventListener('abort', () => resolve('failed'));
            }),
        );
        show(viewWith(null));
      });
      afterEach(() => {
        jest.useRealTimers();
        jest.mocked(postAction).mockImplementation(async () => null);
      });

      it('sends fast taps one at a time, and only the last one that waits', async () => {
        tap('position-0', 'position-1', 'position-0', 'position-1');
        expect(sentMoves()).toEqual([move('select', { position: 0 })]);

        await answer(0);
        await answer(1);
        expect(sentMoves().slice(1)).toEqual([move('select', { position: 1 })]);
        expect(selected()).toBe('position-1');
      });

      it('sends "Zatwierdź" at once: it drops the tap that waits and shows no problem of the tap before it', async () => {
        tap('position-0', 'position-1', 'confirm-selection');
        await act(async () => undefined);

        expect(sentMoves()).toEqual([move('select', { position: 0 }), move('confirm', { position: 1 })]);
        expect(selected()).toBe('position-1');
        expect(byId('confirm-selection-problem')).toBeNull();
      });

      it('has the Positions off until "Zatwierdź" has its answer', async () => {
        show(viewWith(1));
        tap('confirm-selection');
        const isOff = () => byId('position-0')?.hasAttribute('disabled');
        expect(isOff()).toBe(true);

        await answer(0, 'failed');
        expect(isOff()).toBe(false);
      });

      it('gives up a tap with no answer after 4 s and sends the tap that waits', async () => {
        jest.useFakeTimers();
        tap('position-0', 'position-1');
        await act(async () => jest.advanceTimersByTime(3_999));
        expect(sentMoves()).toEqual([move('select', { position: 0 })]);

        await act(async () => jest.advanceTimersByTime(1));
        expect(sentMoves().slice(1)).toEqual([move('select', { position: 1 })]);
        expect(byId('confirm-selection-problem')).toBeNull();
      });

      it('shows no problem for a tap that comes after the Confirmed selection', async () => {
        tap('position-0');
        await answer(0, 'already-confirmed');

        expect(byId('confirm-selection-problem')).toBeNull();
      });

      it('shows the problem of a tap that comes when it is not my turn', async () => {
        tap('position-0');
        await answer(0, 'not-your-turn');

        expect(byId('confirm-selection-problem')?.textContent).toBe(t.gameErrors['not-your-turn']);
      });

      it.each([
        ['the next song', () => show(viewWith(null, { ...mine, cardKey: 'card-2' }))],
        ['another screen', () => show(gameView({ ...mine, playerId: 'Kasia' }))],
      ])('does not send the tap that waits when %s comes', async (_name, change) => {
        tap('position-0', 'position-1');
        change();
        await answer(0);

        expect(sentMoves()).toEqual([move('select', { position: 0 })]);
        expect(selected()).toBeUndefined();
      });

      it('shows the Selection of a view that came during the tap (an undo) once the tap has its answer', async () => {
        tap('position-0');
        show(viewWith(0));
        show(viewWith(null));
        expect(selected()).toBe('position-0');

        await answer(0);
        expect(selected()).toBeUndefined();
      });

      it('shows the Selection of the last view after a failed tap', async () => {
        show(viewWith(1));
        tap('position-0');
        await answer(0, 'failed');

        expect(selected()).toBe('position-1');
        expect(byId('confirm-selection-problem')?.textContent).toBe(t.gameErrors.failed);
      });

      it('keeps an accepted tap until the next view, which can come after the answer', async () => {
        tap('position-0');
        await answer(0);
        expect(selected()).toBe('position-0');

        show(viewWith(null));
        expect(selected()).toBeUndefined();
      });
    });

    it('shows the problem of my latest tap: a new Selection clears a confirm refusal, and its own refusal shows', async () => {
      jest.mocked(postAction).mockResolvedValueOnce('time-over').mockResolvedValueOnce(null);
      show({ ...gameView(mine, SKIP), selection: 1 });
      await act(async () => byId('confirm-selection')?.click());
      expect(byId('confirm-selection-problem')?.textContent).toBe(t.gameErrors['time-over']);

      await act(async () => byId('position-0')?.click());
      expect(byId('confirm-selection-problem')).toBeNull();

      jest.mocked(postAction).mockResolvedValueOnce('paused');
      await act(async () => byId('position-1')?.click());
      expect(byId('confirm-selection-problem')?.textContent).toBe(t.gameErrors.paused);
    });

    it('keeps the refusal of the confirm when the answer to an earlier tap comes after it', async () => {
      let answerTap: (refusal: null) => void = () => undefined;
      jest.mocked(postAction).mockReturnValueOnce(new Promise((resolve) => (answerTap = resolve)));
      show({ ...gameView(mine, SKIP), selection: 1 });
      act(() => byId('position-0')?.click());
      jest.mocked(postAction).mockResolvedValueOnce('time-over');
      await act(async () => byId('confirm-selection')?.click());

      await act(async () => answerTap(null));

      expect(byId('confirm-selection-problem')?.textContent).toBe(t.gameErrors['time-over']);
    });

    it('clears the last skip refusal when I open the skip question again', async () => {
      jest.mocked(postAction).mockResolvedValueOnce('paused');
      show(gameView(mine, SKIP));
      act(() => byId('skip')?.click());
      await act(async () => byId('ask-yes')?.click());
      expect(byId('spend-problem')).not.toBeNull();

      act(() => byId('skip')?.click());
      act(() => byId('ask-no')?.click());

      expect(byId('spend-problem')).toBeNull();
    });

    it('asks "Znasz tytuł i wykonawcę?" once my position is confirmed, with the ask clock and no sheet', () => {
      const asking: PlacingTurnView = {
        ...mine,
        confirmedSelection: 1,
        ask: 'open',
        clock: { name: 'ask', remainingMs: 9_000, frozen: false, durationMs: 10_000 },
      };
      show(gameView(asking));

      expect(screen.container.querySelector('[data-screen="ask"]')).not.toBeNull();
      expect(byId('ask')?.textContent).toContain(t.askStep);
      expect(byId('ask')?.textContent).toContain(t.askStepLead('voice', 10));
      expect(byId('ask-clock')).not.toBeNull();
      expect(byId('selection-timeline')).toBeNull();
    });

    it('closes the timeline sheet when the Ask step and the Answer step start, so the 10 s ask clock is not hidden', () => {
      show(gameView(mine, SKIP));
      act(() => byId('me-bar')?.click());
      expect(byId('my-timeline-sheet')).not.toBeNull();

      const clock = { name: 'ask', remainingMs: 9_000, frozen: false, durationMs: 10_000 } as const;

      for (const turn of [
        { ...mine, confirmedSelection: 1, ask: 'open', clock },
        { ...mine, confirmedSelection: 1, ask: 'yes', clock: { ...clock, name: 'answerStep' } },
      ] satisfies TurnView[]) {
        show(gameView(turn));
        act(() => byId('me-bar')?.click());

        expect(byId('my-timeline-sheet')).toBeNull();
        expect(byId('me-bar')?.hasAttribute('disabled')).toBe(true);
      }
    });

    it('has no skip in the Answer step', () => {
      show(gameView({ ...mine, confirmedSelection: 1, ask: 'yes' }));

      expect(byId('skip')).toBeNull();
    });
  });

  describe('my Answer step', () => {
    const answering: PlacingTurnView = {
      ...SELECTING,
      playerId: 'Ola',
      confirmedSelection: 1,
      ask: 'yes',
      clock: { name: 'answerStep', remainingMs: 7_200, frozen: false, durationMs: 10_000 },
    };
    const typing = (view: PlayingPlayerView): PlayingPlayerView => ({ ...view, answerMode: 'type' });

    const titleField = (): HTMLInputElement => screen.byTestId<HTMLInputElement>('answer-title')!;
    const typeTitle = (title: string): void => typeInto(titleField(), title);

    beforeEach(() => sessionStorage.clear());

    it('says it out loud with a big countdown, "Gotowe" and no sheet when the host chose voice', () => {
      show(gameView(answering));

      expect(screen.container.querySelector('[data-screen="say"]')).not.toBeNull();
      expect(byId('answer-step-clock')?.textContent).toBe('8');
      expect(byId('answer-step-clock')?.getAttribute('aria-label')).toBe(t.sayLeft(8));
      expect(byId('voice-screen')?.textContent).toContain(t.sayNow);
      expect(byId('voice-screen')?.textContent).toContain(t.sayHead);
      expect(byId('give-answer')?.textContent).toBe(t.sayDone);
      expect(byId('answer-title')).toBeNull();
    });

    it('sends the voice Answer with no text when I press "Gotowe"', () => {
      show(gameView(answering));
      act(() => byId('give-answer')?.click());

      expect(sentMoves()).toEqual([move('answer', { position: 1, title: '', artist: '', mode: 'voice' })]);
    });

    it('shows two fields, the ring and "Wyślij" when the host chose typing', () => {
      show(typing(gameView(answering)));

      expect(screen.container.querySelector('[data-screen="type"]')).not.toBeNull();
      expect(byId('type-screen')?.textContent).toContain(t.typeHead);
      expect(byId('type-screen')?.textContent).toContain(t.typeSub);
      expect(byId('answer-step-clock')).not.toBeNull();
      expect(byId('answer-title')).not.toBeNull();
      expect(byId('answer-artist')).not.toBeNull();
      expect(byId('give-answer')?.textContent).toBe(t.typeSend);
    });

    it('keeps what I typed across a reload', () => {
      show(typing(gameView(answering)));
      typeTitle('Baśka');
      screen.unmount();
      screen = mount(null);
      show(typing(gameView(answering)));

      expect(titleField().value).toBe('Baśka');
    });

    it('drops what I typed when Omit song or a Skip brings a new Card in the same Round', () => {
      show(typing(gameView(answering)));
      typeTitle('Baśka');
      show(typing(gameView({ ...SELECTING, playerId: 'Ola', cardKey: 'card-2' })));
      show(typing(gameView({ ...answering, cardKey: 'card-2' })));

      expect(titleField().value).toBe('');
    });

    it('keeps what I typed when an Undo brings back the Selection of the same Card', () => {
      show(typing(gameView(answering)));
      typeTitle('Baśka');
      show(typing(gameView({ ...SELECTING, playerId: 'Ola' })));
      show(typing(gameView(answering)));

      expect(titleField().value).toBe('Baśka');
    });
  });
});
