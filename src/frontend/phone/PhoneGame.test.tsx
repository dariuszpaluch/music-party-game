/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import {
  DEFAULT_SETTINGS,
  type HostSheetView,
  type PlayingPlayerView,
  type PlacingTurnView,
  type RevealView,
  type Spends,
  type StealingTurnView,
  type TableView,
  type TurnView,
} from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { postAction } from '../shared/postAction';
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

const PHONE_HOST: HostSheetView = {
  turnId: 'turn-1',
  undo: { move: 'answer', player: 'Kasia', depth: 1 },
  next: { kind: 'turn', playerId: 'Ola' },
  canChangeSong: true,
  settings: DEFAULT_SETTINGS,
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
  const show = (view: PlayingPlayerView): void =>
    screen.rerender(
      <PlayerKeyContext.Provider value="x">
        <PhoneGame t={t} view={view} />
      </PlayerKeyContext.Provider>,
    );
  /** The requests of the Moves, without those of the host actions. */
  const sentMoves = () =>
    jest.mocked(postAction).mock.calls.filter(([url]) => !url.startsWith('/api/player/phone-host'));
  const move = (address: string, data: object = {}) => [`/api/player/${address}`, data, { 'X-Player-Key': 'x' }];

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
        { 'X-Player-Key': 'x' },
      );
    });

    it('in my own Turn speaks to me with no grammatical gender', () => {
      show(revealedFor('Ola'));

      expect(byId('phone-verdict')?.textContent).toContain(t.verdictTitleOwn);
      expect(byId('phone-verdict')?.textContent).not.toMatch(/łaś|łeś|sama|sam\b/);
      expect(byId('phone-verdict-no')).not.toBeNull();
    });
  });

  describe('the Host sheet of the Phone host', () => {
    const KEY = { 'X-Player-Key': 'x' };
    const REVEAL = makeReveal({
      outcome: 'right',
      answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
    });
    const asPhoneHost = (view: PlayingPlayerView): PlayingPlayerView => ({ ...view, phoneHost: PHONE_HOST });

    const openSheet = (view: PlayingPlayerView): void => {
      show(asPhoneHost(view));
      act(() => byId('host-sheet-open')?.click());
    };

    const flush = () => act(async () => undefined);

    it('has the Host button only on the phone of the Phone host', () => {
      show(gameView(SELECTING));
      expect(byId('host-sheet-open')).toBeNull();

      show(asPhoneHost(gameView(SELECTING)));
      expect(byId('host-sheet-open')?.textContent).toBe('Host');
    });

    it('closes the open sheet when the TV takes the role away, and keeps it closed when the role comes back', () => {
      openSheet(gameView(SELECTING));
      expect(byId('host-sheet')).not.toBeNull();

      show(gameView(SELECTING));
      show(asPhoneHost(gameView(SELECTING)));

      expect(byId('host-sheet')).toBeNull();
    });

    it('shows the host actions of the TV, and Next is locked before the reveal', () => {
      openSheet(gameView(SELECTING));

      const sheet = byId('host-sheet')!;
      expect(sheet.textContent).toContain(t.pause);
      expect(sheet.textContent).toContain(t.undo);
      expect(sheet.textContent).toContain(t.omitSong);
      expect(sheet.textContent).toContain(t.repeatTurn);
      expect(sheet.textContent).toContain(t.playersButton);
      expect(sheet.textContent).toContain(t.settings);
      expect(byId('next-turn')).toHaveProperty('disabled', true);
      expect(byId('their-turn')).not.toBeNull();
    });

    const CHANGE_BUTTONS = ['undo', 'omit-song', 'repeat-turn'];

    const buttonLocks = (view: PlayingPlayerView, phoneHost: Partial<HostSheetView> = {}): unknown[] => {
      show({ ...view, phoneHost: { ...PHONE_HOST, ...phoneHost } });

      return CHANGE_BUTTONS.map((id) => byId(id) && (byId(id) as HTMLButtonElement).disabled);
    };

    it('keeps Undo, Omit song and Repeat turn in their place, locked while they are blocked', () => {
      openSheet(gameView(SELECTING));

      expect(buttonLocks(gameView(SELECTING))).toEqual([false, false, false]);
      expect(buttonLocks(gameView(SELECTING, {}, { paused: true }), { canChangeSong: false })).toEqual([
        true,
        true,
        true,
      ]);
      expect(buttonLocks(gameView(SELECTING), { canChangeSong: false })).toEqual([false, true, true]);
      expect(buttonLocks(gameView(STEAL_OPEN), { canChangeSong: false })).toEqual([false, null, null]);
    });

    it('sends Pause with the Player key and closes the sheet; the game screen stays', async () => {
      openSheet(gameView(SELECTING));

      act(() => byId('pause-toggle')?.click());
      await flush();

      expect(postAction).toHaveBeenCalledWith('/api/player/phone-host/game/pause', {}, KEY);
      expect(byId('host-sheet')).toBeNull();
      expect(byId('their-turn')).not.toBeNull();
    });

    it('sends Next for the shown Turn after the reveal, also while a Verdict waits; locked during a Pause and with nobody left', async () => {
      const revealed = gameView(makeRevealedTurn({ reveal: REVEAL }));
      openSheet({ ...revealed, table: { ...revealed.table, paused: true } });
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

    it('opens the Settings window without the choice of the Phone host, and sends a change with the Player key', () => {
      openSheet(gameView(SELECTING));
      act(() => byId('host-sheet-settings')?.click());

      expect(byId('phone-host')).toBeNull();
      expect(byId('time-selection')).not.toBeNull();
      act(() => screen.container.querySelector<HTMLElement>('[role="radio"][aria-checked="false"]')?.click());

      expect(postAction).toHaveBeenCalledWith('/api/player/phone-host/game/settings', { answerMode: 'voice' }, KEY);
    });

    it('opens the Players window', () => {
      openSheet(gameView(SELECTING));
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

    it.each<{ name: string; screen: string; reveal: RevealView; phoneHost?: HostSheetView }>([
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
      steal: { ...STEAL_OPEN.steal, thief: { playerId: 'Ola', selecting: true } },
    };

    it('does not let "me" open the timeline over "Kradnę!" or my Selection as the thief', () => {
      for (const turn of [STEAL_OPEN, THIEF_SELECTING]) {
        show(gameView(turn));
        act(() => byId('me-bar')?.click());

        expect(byId('my-timeline-sheet')).toBeNull();
        expect(byId('me-bar')?.hasAttribute('disabled')).toBe(true);
      }
    });

    it('keeps my Selection across a pause', () => {
      show(gameView(THIEF_SELECTING));
      act(() => byId('steal-position-0')?.click());
      show(gameView(THIEF_SELECTING, {}, { paused: true }));
      expect(byId('steal-position-0')).toBeNull();

      show(gameView(THIEF_SELECTING));

      expect(byId('steal-position-0')?.getAttribute('aria-pressed')).toBe('true');
      expect(byId('steal-confirm')?.hasAttribute('disabled')).toBe(false);
    });

    it.each(['failed', 'paused'] as const)(
      'keeps my Selection and shows the problem after "%s", and I can confirm it again',
      async (problem) => {
        jest.mocked(postAction).mockResolvedValueOnce(problem);
        show(gameView(THIEF_SELECTING));
        act(() => byId('steal-position-0')?.click());
        await act(async () => byId('steal-confirm')?.click());

        expect(byId('steal-position-0')?.getAttribute('aria-pressed')).toBe('true');
        expect(byId('steal-problem')?.textContent).toBe(t.gameErrors[problem]);

        await act(async () => byId('steal-confirm')?.click());

        const confirmSteal = move('steal', { position: 0 });
        expect(sentMoves()).toEqual([confirmSteal, confirmSteal]);
        expect(byId('steal-problem')).toBeNull();
      },
    );

    it('has no Selection after an accepted Steal, also when an Undo brings the same Steal back', async () => {
      show(gameView(THIEF_SELECTING));
      act(() => byId('steal-position-0')?.click());
      await act(async () => byId('steal-confirm')?.click());
      show(gameView(SELECTING));
      show(gameView(THIEF_SELECTING));

      expect(byId('steal-position-0')?.getAttribute('aria-pressed')).toBe('false');
      expect(byId('steal-confirm')?.hasAttribute('disabled')).toBe(true);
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
      expect(byId('skip')?.textContent).toBe(t.skip);
      expect(byId('skip')?.hasAttribute('disabled')).toBe(false);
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

    it('drops what I typed when Repeat turn, Omit song or a Skip brings a new Card in the same Round', () => {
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
