/**
 * @jest-environment jsdom
 */

import type { EndedPlayerView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { mount, type Mounted } from '../../testing/mount';
import { makePhoneView, makePlayer, makeTable, makeTimeline } from '../../testing/viewFixtures';
import { PhoneEnd } from './PhoneEnd';

const render = (me: string, places: number[]): Mounted => {
  const players = places.map((_, i) =>
    makePlayer({ id: `P${i + 1}`, timeline: makeTimeline(Array<number>(10 - i).fill(1990)) }),
  );
  const view: EndedPlayerView = {
    ...makePhoneView({ me: players.find(({ id }) => id === me)! }),
    phase: 'ended',
    players,
    table: makeTable({ target: 10 }),
    standings: players.map(({ id }, i) => ({ playerId: id, place: places[i]! })),
    selection: null,
    phoneHost: null,
  };

  return mount(<PhoneEnd t={DICTIONARY.pl} view={view} />);
};

const tag = ({ byTestId }: Mounted): string | null | undefined => byTestId('phone-end-tag')?.textContent;
const notes = ({ byTestId }: Mounted): string | null | undefined =>
  byTestId('phone-end-notes')?.getAttribute('data-count');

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
      const screen = render(me, [1, 2, 3, 4, 5, 6, 7, 8]);
      const names = [...screen.container.querySelectorAll('[data-testid="phone-end-list"] .name')].map(
        (name) => name.textContent,
      );

      expect({
        medal: screen.byTestId('phone-end-hero')?.getAttribute('data-medal'),
        award: tag(screen),
        title: screen.byTestId('phone-end-title')?.textContent,
        line: screen.container.querySelector('.heroSub')?.textContent,
        noteCount: notes(screen),
        ownRows: names.filter((name) => name?.includes('(Ty)')),
      }).toEqual(expected);
    },
  );

  it('gives tied players the same record', () => {
    const screen = render('P2', [1, 1, 3]);
    expect(tag(screen)).toBe('Złota płyta');
    expect(screen.byTestId('phone-end-title')?.textContent).toContain('Wygrywasz!');
    expect(notes(screen)).toBe('18');
    const rows = [...screen.container.querySelectorAll('[data-testid="phone-end-list"] li')];
    expect(rows.map((row) => row.getAttribute('data-place'))).toEqual(['1', '1', '3']);
  });

  it('lists every player with the card count and its Polish unit', () => {
    const screen = render('P1', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const rows = [...screen.container.querySelectorAll('[data-testid="phone-end-list"] li')];
    expect(rows).toHaveLength(10);
    expect(rows[0]!.textContent).toContain('P1 (Ty)');
    expect(rows[0]!.textContent).toContain('10 kart');
    expect(rows[9]!.textContent).toContain('1 karta');
    expect(rows[7]!.textContent).toContain('3 karty');
    expect(rows[0]!.lastElementChild?.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  });
});
