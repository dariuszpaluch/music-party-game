/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { Outcome, PublicPlayer, RevealView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { WatchReveal } from './WatchReveal';

const t = DICTIONARY.pl;
const card = (year: number) => ({
  year,
  title: `T${year}`,
  artist: `A${year}`,
});
const player = (id: string, years: number[]): PublicPlayer => ({
  id,
  name: id,
  color: '#33c0e4',
  avatar: 'kasia',
  phone: true,
  tokens: 3,
  timeline: years.map(card),
  stats: { steals: 0, right: 0 },
});
const ACTIVE = player('Kasia', [1977, 1983, 1992, 2001]);
const THIEF = player('Tomek', [2000]);
const ME = player('Ola', [1990]);
const REVEAL: RevealView = {
  turnId: 'x',
  card: card(1999),
  cover: null,
  outcome: 'wrong',
  answer: null,
  steals: [],
  stolenBy: null,
};

/** Renders the reveal stage as seen by `me` and returns the container. */
const render = (reveal: Partial<RevealView>, me: PublicPlayer = ME, lockedGap: number | null = 2): HTMLElement => {
  const host = document.createElement('div');
  document.body.append(host);
  act(() =>
    createRoot(host).render(
      <WatchReveal
        t={t}
        token="x"
        me={me}
        players={[ACTIVE, THIEF, me]}
        active={ACTIVE}
        lockedGap={lockedGap}
        reveal={{ ...REVEAL, ...reveal }}
        round={1}
        phaseChip={null}
        paused={false}
      />,
    ),
  );
  return host;
};
/** Whether my dock (the one with the trade button) wears the win outline. */
const dockWins = (host: HTMLElement): boolean => /win/.test(byId(host, 'trade')?.parentElement?.className ?? '');
const byId = (host: HTMLElement, id: string) => host.querySelector(`[data-testid="${id}"]`);

describe('WatchReveal', () => {
  it('a miss: PUDŁO, the wrong gap line and the right gap above the card', () => {
    const host = render({});
    expect(byId(host, 'phone-result')?.getAttribute('data-outcome')).toBe('wrong');
    expect(host.querySelector('[aria-label="PUDŁO"]')).not.toBeNull();
    expect(host.textContent).toContain(t.revealMissLine('Kasia', '1983 - 1992'));
    expect(host.textContent).toContain(t.revealRightGap('1992 - 2001'));
    expect(byId(host, 'phone-card')?.textContent).toContain('T1999');
  });

  it('a hit: TRAFIONE! and the right gap line, no "right gap" caption', () => {
    const host = render({ outcome: 'right' });
    expect(host.querySelector('[aria-label="TRAFIONE!"]')).not.toBeNull();
    expect(host.textContent).toContain(t.revealHitLine('Kasia', '1992 - 2001'));
    expect(host.textContent).not.toContain(t.revealRightGap('1992 - 2001'));
  });

  it.each<Outcome>(['timeout', 'ended'])('%s: a plain heading, no neon sign', (outcome) => {
    const host = render({ outcome });
    expect(host.querySelector('[aria-label="PUDŁO"]')).toBeNull();
    expect(byId(host, 'phone-result')?.textContent).toContain(t.theirResult('Kasia', t.outcome[outcome]));
  });

  it('my steal won: the card flies to my timeline, the lime panel and the win dock', () => {
    const host = render({
      stolenBy: ME.id,
      steals: [{ playerId: ME.id, gap: 3 }],
    });
    expect(host.textContent).toContain(t.revealCardFlies);
    const panel = byId(host, 'phone-steal-result');
    expect(panel?.getAttribute('data-won')).toBe('true');
    expect(panel?.textContent).toContain(t.stealWon);
    expect(panel?.textContent).toContain(t.revealPlusCard);
    expect(dockWins(host)).toBe(true);
  });

  it('my steal lost: the neutral line, no win dock', () => {
    const host = render({ steals: [{ playerId: ME.id, gap: 3 }] });
    const panel = byId(host, 'phone-steal-result');
    expect(panel?.getAttribute('data-won')).toBe('false');
    expect(panel?.textContent).toContain(t.stealLost);
    expect(dockWins(host)).toBe(false);
  });

  it("someone else's steal won: one line says who gets the card", () => {
    const host = render({
      stolenBy: THIEF.id,
      steals: [{ playerId: THIEF.id, gap: 3 }],
    });
    expect(byId(host, 'phone-steal-result')?.textContent).toContain(t.stealCardGoesTo('Tomek'));
    expect(host.textContent).not.toContain(t.revealCardFlies);
  });

  it('the status row says "Odsłona" and the page keeps no inline timeline', () => {
    const host = render({});
    expect(byId(host, 'watch-status')?.textContent).toBe(t.watchReveal);
    expect(byId(host, 'my-timeline')).toBeNull();
  });
});
