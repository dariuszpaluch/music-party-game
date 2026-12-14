/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { AnswerView, PublicPlayer, TableView, TurnView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { ICONS } from '../shared/lucide';
import { AnswerResult, PhoneGame, type PhoneGameView } from './PhoneGame';

const t = DICTIONARY.pl;
const EMPTY: AnswerView = { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false };

/** Renders the answer row and returns the container. */
const render = (answer: Partial<AnswerView>): HTMLElement => {
  const host = document.createElement('div');
  act(() => createRoot(host).render(<AnswerResult t={t} answer={{ ...EMPTY, ...answer }} />));
  return host;
};
const row = (host: HTMLElement) => host.querySelector('[data-testid="phone-answer"]');
/** The inner markup of the row's icon, to tell the Lucide icon apart. */
const icon = (host: HTMLElement) => row(host)?.querySelector('svg')?.innerHTML;
/** A Lucide icon as the DOM writes it back (`<path></path>`, not `<path />`). */
const markup = (name: keyof typeof ICONS): string => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.innerHTML = ICONS[name];
  return svg.innerHTML;
};

describe('AnswerResult', () => {
  it('hides an empty typed answer while the host decides and after a "Nie"', () => {
    expect(row(render({}))).toBeNull();
    expect(row(render({ verdict: 'none' }))).toBeNull();
  });

  it('shows an empty answer once the host gives the token, with the token won', () => {
    const host = render({ verdict: 'given', tokenGranted: true });

    expect(row(host)?.getAttribute('data-verdict')).toBe('given');
    expect(icon(host)).toBe(markup('check'));
    expect(host.querySelector('[data-testid="phone-token-won"]')?.textContent).toContain(t.answerTokenWon);
  });

  it('shows a spoken answer and a typed one while the host decides, with an hourglass, not a red X', () => {
    for (const answer of [{ mode: 'voice' as const }, { title: 'Wonderwall' }]) {
      const host = render(answer);
      expect(row(host)?.textContent).toContain(t.answerPending);
      expect(icon(host)).toBe(markup('hourglass'));
    }
  });

  it('shows a typed answer the host refused with the red X', () => {
    expect(icon(render({ title: 'Wonderwall', verdict: 'none' }))).toBe(markup('x'));
  });
});

const player = (id: string, tokens = 2): PublicPlayer => ({
  id,
  name: id,
  color: '#33c0e4',
  avatar: 'kasia',
  phone: true,
  tokens,
  timeline: [{ year: 1990, title: 'T', artist: 'A' }],
  stats: { steals: 0, right: 0 },
});
const GAP_PICK: TurnView = {
  playerId: 'Kasia',
  step: 'guessing',
  gap: null,
  pickedGap: null,
  selectedGap: null,
  steal: null,
  clock: { name: 'gapPick', remainingMs: 42_000, frozen: false, durationMs: 60_000 },
  ask: null,
  reveal: null,
};
const STEAL_OPEN: TurnView = {
  ...GAP_PICK,
  step: 'stealing',
  gap: 1,
  clock: null,
  steal: { remainingMs: 8_000, frozen: false, durationMs: 10_000, picks: [], thief: null, passed: [] },
};

/** Ola's view of Kasia's turn. */
const gameView = (turn: TurnView, tokens = 2, table: Partial<TableView> = {}): PhoneGameView => {
  const me = player('Ola', tokens);
  return {
    phase: 'playing',
    answerMode: 'voice',
    titleMs: 10_000,
    me,
    players: [player('Kasia'), me],
    standings: null,
    selectedGap: null,
    table: {
      paused: false,
      pending: [],
      round: 1,
      target: 10,
      order: ['Kasia', 'Ola'],
      editions: [],
      turn,
      trade: null,
      lastRound: false,
      tieBreak: null,
      ...table,
    },
  };
};

describe('PhoneGame frame', () => {
  let host: HTMLElement;
  let root: Root;
  const byId = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const show = (view: PhoneGameView): void => act(() => root.render(<PhoneGame t={t} view={view} token="x" />));

  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    // jsdom has no modal dialogs; the sheet only needs the call to exist
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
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

  it('shows "me" on top and the wait screen on another turn, with no trade below 3 tokens', () => {
    show(gameView(GAP_PICK));

    expect(byId('me-bar')).not.toBeNull();
    expect(byId('their-turn')?.textContent).toContain('Teraz gra Kasia');
    expect(byId('trade')).toBeNull();
  });

  it('asks NIE / TAK before a trade, and NIE goes back to the wait screen', () => {
    show(gameView(GAP_PICK, 3));
    act(() => byId('trade')?.click());

    expect(byId('ask')?.textContent).toContain(t.tradeAsk);
    expect(byId('their-turn')).toBeNull();
    expect(byId('trade')).toBeNull();

    act(() => byId('ask-no')?.click());

    expect(byId('ask')).toBeNull();
    expect(byId('their-turn')).not.toBeNull();
  });

  it('has no trade in the steal window', () => {
    show(gameView(STEAL_OPEN, 3));

    expect(byId('trade')).toBeNull();
  });

  it('a pause shows one screen under "me" with nothing to tap, and the trade question comes back after it', () => {
    show(gameView(GAP_PICK, 3));
    act(() => byId('trade')?.click());
    show(gameView(GAP_PICK, 3, { paused: true }));

    expect(byId('phone-paused')?.textContent).toContain('Gra wstrzymana');
    expect(byId('phone-paused')?.textContent).toContain('Host wstrzymał grę.');
    expect([...host.querySelectorAll('button')].map((b) => b.dataset.testid)).toEqual(['me-bar']);

    show(gameView(GAP_PICK, 3));

    expect(byId('ask')).not.toBeNull();
  });

  it('drops an open trade question when the turn moves on, so it does not pop up again on the next wait screen', () => {
    show(gameView(GAP_PICK, 3));
    act(() => byId('trade')?.click());
    show(gameView(STEAL_OPEN, 3));
    show(gameView({ ...GAP_PICK, step: 'revealed', gap: 1, clock: null }, 3));

    expect(byId('ask')).toBeNull();
  });

  it('opens my timeline from "me", and closes it when the steal window opens, so "Kradnę!" is not hidden', () => {
    show(gameView(GAP_PICK));
    act(() => byId('me-bar')?.click());
    expect(byId('my-timeline-sheet')).not.toBeNull();

    show(gameView(STEAL_OPEN));

    expect(byId('my-timeline-sheet')).toBeNull();
  });

  describe('as the thief', () => {
    const SPICK: TurnView = {
      ...STEAL_OPEN,
      steal: { ...STEAL_OPEN.steal!, thief: { playerId: 'Ola', picking: true } },
    };

    it('does not let "me" open the timeline over "Kradnę!" or my steal pick', () => {
      for (const turn of [STEAL_OPEN, SPICK]) {
        show(gameView(turn));
        act(() => byId('me-bar')?.click());

        expect(byId('my-timeline-sheet')).toBeNull();
        expect(byId('me-bar')?.hasAttribute('disabled')).toBe(true);
      }
    });

    it('keeps my selected gap across a pause', () => {
      show(gameView(SPICK));
      act(() => byId('steal-gap-0')?.click());
      show(gameView(SPICK, 2, { paused: true }));
      expect(byId('steal-gap-0')).toBeNull();

      show(gameView(SPICK));

      expect(byId('steal-gap-0')?.getAttribute('aria-pressed')).toBe('true');
      expect(byId('steal-confirm')?.hasAttribute('disabled')).toBe(false);
    });
  });

  it('shows the late join and the last round as a line under "me"', () => {
    show(gameView(GAP_PICK, 2, { pending: ['Ola'], lastRound: true }));

    expect(byId('late-banner')?.textContent).toBe(t.lateTitle);
    expect(byId('phone-last-round')?.textContent).toBe(t.lastRound);
    expect(byId('their-turn')).not.toBeNull();
  });

  describe('my gap pick', () => {
    const mine: TurnView = { ...GAP_PICK, playerId: 'Ola' };

    it('shows the question with its ring, the gaps, "Zatwierdź" off until a gap is picked, and the skip line', () => {
      show(gameView(mine));

      expect(byId('my-turn')?.textContent).toContain(t.whereFitsSong);
      expect(byId('my-turn')?.textContent).toContain(t.pickGapSub);
      expect(byId('gap-clock')).not.toBeNull();
      expect(byId('gap-0')).not.toBeNull();
      expect(byId('gap-1')?.textContent).toBe(t.gapHere);
      expect(byId('gap-confirm')?.hasAttribute('disabled')).toBe(true);
      expect(byId('skip')?.textContent).toBe(t.skip);
      expect(byId('skip')?.hasAttribute('disabled')).toBe(false);
    });

    it('has the skip line off without a token', () => {
      show(gameView(mine, 0));

      expect(byId('skip')?.hasAttribute('disabled')).toBe(true);
    });

    it('asks NIE / TAK before a skip, and NIE goes back to the gap pick with the picked gap kept', () => {
      show({ ...gameView(mine), selectedGap: 1 });
      act(() => byId('skip')?.click());

      expect(byId('ask')?.textContent).toContain(t.skipAsk);
      expect(byId('ask')?.textContent).toContain(t.skipChip);
      expect(byId('gap-picker')).toBeNull();

      act(() => byId('ask-no')?.click());

      expect(byId('ask')).toBeNull();
      expect(byId('gap-1')?.getAttribute('aria-pressed')).toBe('true');
      expect(byId('gap-confirm')?.hasAttribute('disabled')).toBe(false);
    });

    it('asks "Znasz tytuł i wykonawcę?" once my gap is confirmed, with the ask clock and no sheet', () => {
      const asking: TurnView = {
        ...mine,
        pickedGap: 1,
        ask: 'open',
        clock: { name: 'ask', remainingMs: 9_000, frozen: false, durationMs: 10_000 },
      };
      show(gameView(asking));

      expect(host.querySelector('[data-screen="ask"]')).not.toBeNull();
      expect(byId('ask')?.textContent).toContain(t.titleAsk);
      expect(byId('ask')?.textContent).toContain(t.titleAskLead('voice', 10));
      expect(byId('ask-clock')).not.toBeNull();
      expect(byId('gap-picker')).toBeNull();
      expect(byId('title-sheet')).toBeNull();
    });

    it('has no skip in the title step', () => {
      show(gameView({ ...mine, pickedGap: 1 }));

      expect(byId('skip')).toBeNull();
    });
  });
});
