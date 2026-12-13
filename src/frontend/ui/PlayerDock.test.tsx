/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { PLAYER_COLORS, type PublicPlayer } from '../../shared/game';
import { PlayerDock, type PlayerDockProps } from './PlayerDock';

/**
 * My seat with some tokens and cards.
 * @param tokens - Tokens held.
 * @param cards - Cards on my timeline.
 * @returns the player.
 */
const me = (tokens: number, cards: number): PublicPlayer => ({
  id: 'p1',
  name: 'Ola',
  color: PLAYER_COLORS[0],
  avatar: 'ola',
  phone: true,
  tokens,
  timeline: Array.from({ length: cards }, (_, i) => ({
    title: `T${i}`,
    artist: 'A',
    year: 1990 + i,
  })),
  stats: { steals: 0, right: 0 },
});

let container: HTMLDivElement;
let root: Root;

/**
 * Renders the dock with no-op callbacks unless the props say otherwise.
 * @param props - The props that differ from the default.
 */
const render = (props: Partial<PlayerDockProps> & Pick<PlayerDockProps, 'player'>): void =>
  act(() => root.render(<PlayerDock onShowTimeline={jest.fn()} onTrade={jest.fn()} {...props} />));

/**
 * Finds a button by its accessible name.
 * @param name - The `aria-label`.
 * @returns the button.
 */
const byName = (name: string): HTMLButtonElement => container.querySelector(`button[aria-label="${name}"]`)!;

/**
 * Finds the "show my timeline" button by the description that says what it does.
 * @param description - The text of the description.
 * @returns the button.
 */
const byDescription = (description: string): HTMLButtonElement | null => {
  const id = [...container.querySelectorAll('[id]')].find((el) => el.textContent === description)?.id;
  return container.querySelector(`button[aria-describedby="${id}"]`);
};

describe('PlayerDock', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([
    [3, 5, 'pl', 'Ty', '3 żetony · 5 kart'],
    [1, 1, 'pl', 'Ty', '1 żeton · 1 karta'],
    [0, 2, 'pl', 'Ty', '0 żetonów · 2 karty'],
    [5, 22, 'pl', 'Ty', '5 żetonów · 22 karty'],
    [1, 1, 'en', 'You', '1 token · 1 card'],
    [3, 5, 'en', 'You', '3 tokens · 5 cards'],
  ] as const)('with %i tokens and %i cards in %s shows %s and "%s"', (tokens, cards, lang, you, line) => {
    render({ player: me(tokens, cards), lang });
    expect(container.textContent).toContain(you);
    expect(container.textContent).toContain(line);
    expect(container.querySelector('[role="img"]')!.getAttribute('aria-label')).toContain(String(tokens));
  });

  it('opens my timeline with a tap on the left part', () => {
    const onShowTimeline = jest.fn();
    render({ player: me(2, 5), onShowTimeline });
    act(() => byDescription('Pokaż moją oś czasu')!.click());
    expect(onShowTimeline).toHaveBeenCalledTimes(1);
    render({ player: me(2, 5), lang: 'en', onShowTimeline });
    expect(byDescription('Show my timeline')).not.toBeNull();
  });

  it('keeps the visible text as the name of the timeline button: no aria-label on it', () => {
    render({ player: me(2, 5) });
    const button = byDescription('Pokaż moją oś czasu')!;
    expect(button.hasAttribute('aria-label')).toBe(false);
    expect(button.textContent).toContain('Ty');
    expect(button.textContent).toContain('2 żetony · 5 kart');
  });

  it('trades from 3 tokens and switches "Wymień" off below 3 or when the screen says so', () => {
    const onTrade = jest.fn();
    render({ player: me(3, 5), onTrade });
    const trade = byName('Wymień 3 żetony na kartę');
    expect(trade.textContent).toBe('Wymień');
    expect(trade.dataset.testid).toBe('trade');
    act(() => trade.click());
    expect(onTrade).toHaveBeenCalledTimes(1);
    render({ player: me(2, 5), onTrade });
    expect(byName('Wymień 3 żetony na kartę').disabled).toBe(true);
    render({ player: me(4, 5), onTrade, tradeDisabled: true });
    expect(byName('Wymień 3 żetony na kartę').disabled).toBe(true);
    render({ player: me(3, 5), lang: 'en', onTrade });
    expect(byName('Trade 3 tokens for a card').textContent).toBe('Trade');
  });

  it('gets the lime outline and a lime ring after my steal won', () => {
    render({ player: me(2, 6) });
    expect(container.firstElementChild!.className).not.toContain('win');
    expect(container.querySelector('[class*="ringed"]')).toBeNull();
    render({ player: me(2, 6), win: true });
    expect(container.firstElementChild!.className).toContain('win');
    expect(container.querySelector('[class*="ringed"]')).not.toBeNull();
  });
});
