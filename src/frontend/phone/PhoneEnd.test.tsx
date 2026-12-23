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
    {
      me: 'P1',
      medal: 'gold',
      award: 'Złota płyta',
      title: 'Wygrywasz!',
      line: 'Koniec gry · 1.\u00a0miejsce',
      noteCount: '18',
      ownRows: ['P1 (Ty)'],
    },
    {
      me: 'P2',
      medal: 'silver',
      award: 'Srebrna płyta',
      title: '2.\u00a0miejsce',
      line: 'Koniec gry · jesteś w top 3',
      noteCount: '11',
      ownRows: ['P2 (Ty)'],
    },
    {
      me: 'P3',
      medal: 'bronze',
      award: 'Brązowa płyta',
      title: '3.\u00a0miejsce',
      line: 'Koniec gry · jesteś w top 3',
      noteCount: '6',
      ownRows: ['P3 (Ty)'],
    },
    {
      me: 'P5',
      medal: 'none',
      award: 'Twoja płyta',
      title: '5.\u00a0miejsce',
      line: 'Koniec gry · Twój wynik',
      noteCount: undefined,
      ownRows: ['P5 (Ty)'],
    },
    {
      me: 'P8',
      medal: 'none',
      award: 'Twoja płyta',
      title: '8.\u00a0miejsce',
      line: 'Koniec gry · Twój wynik',
      noteCount: undefined,
      ownRows: ['P8 (Ty)'],
    },
  ])(
    '$me gets the medal $medal, the tag $award, the title $title, the line "$line" and $noteCount notes',
    ({ me, ...expected }) => {
      const host = render(me, [1, 2, 3, 4, 5, 6, 7, 8]);
      const names = [...host.querySelectorAll('[data-testid="phone-end-list"] .name')].map((name) => name.textContent);

      expect({
        medal: host.querySelector('[data-testid="phone-end-hero"]')?.getAttribute('data-medal'),
        award: tag(host),
        title: host.querySelector('[data-testid="phone-end-title"]')?.textContent,
        line: host.querySelector('.heroSub')?.textContent,
        noteCount: notes(host),
        ownRows: names.filter((name) => name?.includes('(Ty)')),
      }).toEqual(expected);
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
