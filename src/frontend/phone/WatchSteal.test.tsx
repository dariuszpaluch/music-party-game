/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { PublicPlayer, StealWindow } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import type { StealStage } from './watchStage';
import { WatchSteal } from './WatchSteal';

const t = DICTIONARY.pl;
const card = (year: number) => ({
  year,
  title: `T${year}`,
  artist: `A${year}`,
});
const player = (id: string, tokens: number, years: number[]): PublicPlayer => ({
  id,
  name: id,
  color: '#33c0e4',
  avatar: 'kasia',
  phone: true,
  tokens,
  timeline: years.map(card),
  stats: { steals: 0, right: 0 },
});
const ACTIVE = player('Kasia', 3, [1977, 1983, 1992]);
const THIEF = player('Tomek', 3, [2000]);
const WINDOW: StealWindow = {
  remainingMs: 8_000,
  frozen: false,
  durationMs: 10_000,
  picks: [],
  thief: null,
};

/** Renders the steal stage as seen by `me` and returns the container. */
const render = (stage: StealStage, me: PublicPlayer, steal: Partial<StealWindow> = {}, paused = false): HTMLElement => {
  const host = document.createElement('div');
  document.body.append(host);
  act(() =>
    createRoot(host).render(
      <WatchSteal
        t={t}
        token="x"
        me={me}
        players={[ACTIVE, THIEF, me]}
        active={ACTIVE}
        lockedGap={2}
        steal={{ ...WINDOW, ...steal }}
        clock={null}
        stage={stage}
        round={1}
        phaseChip={null}
        paused={paused}
      />,
    ),
  );
  return host;
};
const byId = (host: HTMLElement, id: string) => host.querySelector(`[data-testid="${id}"]`);

describe('WatchSteal', () => {
  it('stealopen: the steal button is on with a token and off with the reason without one', () => {
    const rich = render('stealopen', player('Ola', 3, []));
    expect((byId(rich, 'steal-button') as HTMLButtonElement).disabled).toBe(false);
    expect(rich.textContent).toContain(t.stealPanelText('Kasia', '1983 - 1992'));

    const poor = render('stealopen', player('Ola', 0, []));
    expect((byId(poor, 'steal-button') as HTMLButtonElement).disabled).toBe(true);
    expect(poor.textContent).toContain(t.stealNoTokens);
  });

  it('othersteals: shows the thief and no steal button', () => {
    const host = render('othersteals', player('Ola', 3, []), {
      thief: { playerId: 'Tomek', picking: true },
    });
    expect(host.textContent).toContain(t.stealThiefName('Tomek'));
    expect(byId(host, 'steal-button')).toBeNull();
  });

  it('othersteals: the clock stands still only while the thief picks, then the window runs', () => {
    const picking = render('othersteals', player('Ola', 3, []), { thief: { playerId: 'Tomek', picking: true } });
    expect(byId(picking, 'steal-still')?.textContent).toContain(t.stealClockStill);
    expect(byId(picking, 'steal-running')).toBeNull();

    const sent = render('othersteals', player('Ola', 3, []), {
      thief: { playerId: 'Tomek', picking: false },
      picks: [{ playerId: 'Tomek', gap: 3 }],
    });
    expect(byId(sent, 'steal-still')).toBeNull();
    expect(byId(sent, 'steal-running')?.textContent).toContain(t.stealReported);
    expect(sent.textContent).toContain(t.stealThiefPicked);
    expect(sent.textContent).not.toContain(t.stealOnTimeline('Kasia'));
    expect(sent.textContent).not.toContain(t.stealClockStill);
    expect(byId(sent, 'steal-ring')).not.toBeNull();
  });

  it('othersteals: a thief who ran out of time without a pick is not shown as stealing', () => {
    const host = render('othersteals', player('Ola', 3, []), { thief: { playerId: 'Tomek', picking: false } });
    expect(host.textContent).toContain(t.stealThiefTimedOut('Tomek'));
    expect(host.textContent).toContain(t.stealWindowRunning);
    expect(host.textContent).not.toContain(t.stealThiefName('Tomek'));
    expect(host.textContent).not.toContain(t.stealReported);
    expect(host.textContent).not.toContain(t.stealOnTimeline('Kasia'));
  });

  it('othersteals: a thief missing from the players gets a generic title', () => {
    const host = render('othersteals', player('Ola', 3, []), { thief: { playerId: 'Nobody', picking: true } });
    expect(host.textContent).toContain(t.stealSomeone);
  });

  it('stealopen: a paused game shows why the steal button is off', () => {
    const host = render('stealopen', player('Ola', 3, []), {}, true);
    expect((byId(host, 'steal-button') as HTMLButtonElement).disabled).toBe(true);
    expect(host.textContent).toContain(t.pausedPhone);
  });

  it('isteal: the confirm button waits for a gap, the locked gap cannot be picked', () => {
    const host = render('isteal', player('Ola', 2, []), {
      thief: { playerId: 'Ola', picking: true },
    });
    expect((byId(host, 'steal-confirm') as HTMLButtonElement).disabled).toBe(true);
    expect(byId(host, 'steal-gap-locked')).not.toBeNull();
    expect(byId(host, 'steal-gap-2')).toBeNull();

    act(() => (byId(host, 'steal-gap-3') as HTMLButtonElement).click());
    expect((byId(host, 'steal-confirm') as HTMLButtonElement).disabled).toBe(false);
  });

  it('stealdone: shows my paid pick, or a neutral timeout message without a pick', () => {
    const me = player('Ola', 2, []);
    const thief = { playerId: 'Ola', picking: false };
    const done = render('stealdone', me, {
      thief,
      picks: [{ playerId: 'Ola', gap: 3 }],
    });
    expect(byId(done, 'steal-done')?.textContent).toContain(t.stealDone('po 1992'));
    expect(byId(done, 'steal-gap-mine')).not.toBeNull();

    const late = render('stealdone', me, { thief });
    expect(byId(late, 'steal-timeout')?.textContent).toBe(t.stealTimeout);
    expect(byId(late, 'steal-done')).toBeNull();
  });
});
