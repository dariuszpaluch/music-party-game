/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { PlayerView, PublicPlayer, TableView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { PhoneEnd } from './PhoneEnd';

const player = (id: string, cards: number): PublicPlayer => ({
  id,
  name: id,
  color: '#fff',
  avatar: 'avatar-1',
  phone: true,
  tokens: 2,
  timeline: Array.from({ length: cards }, () => ({ title: 't', artist: 'a', year: 1990 })),
  stats: { steals: 0, right: 0 },
});
const table = { target: 10 } as TableView;

const render = (me: string, places: number[]): HTMLElement => {
  const players = places.map((_, i) => player(`P${i + 1}`, 10 - i));
  const view = { me: players.find(({ id }) => id === me)!, players } as unknown as PlayerView;
  const standings = players.map(({ id }, i) => ({ playerId: id, place: places[i]! }));
  const host = document.createElement('div');
  act(() => createRoot(host).render(<PhoneEnd t={DICTIONARY.pl} view={view} table={table} standings={standings} />));

  return host;
};

const tag = (host: HTMLElement): string | null | undefined =>
  host.querySelector('[data-testid="phone-end-tag"]')?.textContent;
const notes = (host: HTMLElement): string | null | undefined =>
  host.querySelector('[data-testid="phone-end-notes"]')?.getAttribute('data-count');

describe('PhoneEnd', () => {
  it.each([
    ['P1', 'gold', 'Złota płyta', 'Wygrywasz!', 'Koniec gry · 1.\u00a0miejsce', '18'],
    ['P2', 'silver', 'Srebrna płyta', '2.\u00a0miejsce', 'Koniec gry · jesteś w top 3', '11'],
    ['P3', 'bronze', 'Brązowa płyta', '3.\u00a0miejsce', 'Koniec gry · jesteś w top 3', '6'],
    ['P5', 'none', 'Twoja płyta', '5.\u00a0miejsce', 'Koniec gry · Twój wynik', undefined],
    ['P8', 'none', 'Twoja płyta', '8.\u00a0miejsce', 'Koniec gry · Twój wynik', undefined],
  ])(
    '%s gets the medal %s, the tag %s, the title %s, the line "%s" and %s notes',
    (me, medal, award, title, line, count) => {
      const host = render(me, [1, 2, 3, 4, 5, 6, 7, 8]);
      expect(host.querySelector('[data-testid="phone-end-hero"]')?.getAttribute('data-medal')).toBe(medal);
      expect(tag(host)).toBe(award);
      expect(host.querySelector('[data-testid="phone-end-title"]')?.textContent).toBe(title);
      expect(host.querySelector('.heroSub')?.textContent).toBe(line);
      expect(notes(host)).toBe(count);
      const names = [...host.querySelectorAll('[data-testid="phone-end-list"] .name')].map((name) => name.textContent);
      expect(names.filter((name) => name?.includes('(Ty)'))).toEqual([`${me} (Ty)`]);
    },
  );

  it('gives tied players the same record', () => {
    const host = render('P2', [1, 1, 3]);
    expect(tag(host)).toBe('Złota płyta');
    expect(host.querySelector('[data-testid="phone-end-title"]')?.textContent).toContain('Wygrywasz!');
    expect(notes(host)).toBe('18');
    const rows = [...host.querySelectorAll('[data-testid="phone-end-list"] li')];
    expect(rows.map((row) => row.getAttribute('data-place'))).toEqual(['1', '1', '3']);
  });

  it('lists every player with the card count and its Polish unit', () => {
    const host = render('P1', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const rows = [...host.querySelectorAll('[data-testid="phone-end-list"] li')];
    expect(rows).toHaveLength(10);
    expect(rows[0]!.textContent).toContain('P1 (Ty)');
    expect(rows[0]!.textContent).toContain('10 kart');
    expect(rows[9]!.textContent).toContain('1 karta');
    expect(rows[7]!.textContent).toContain('3 karty');
    expect(rows[0]!.lastElementChild?.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  });
});
