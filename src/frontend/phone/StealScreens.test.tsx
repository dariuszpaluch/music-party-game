/**
 * @jest-environment jsdom
 */
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { PublicPlayer, StealWindow } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { OtherSteals, OwnSteal, StealDone, StealPassed } from './StealInfo';
import { StealOffer } from './StealOffer';
import { ThiefSelection } from './ThiefSelection';

const t = DICTIONARY.pl;
const player = (id: string, tokens: number, years: number[]): PublicPlayer => ({
  id,
  name: id,
  color: '#33c0e4',
  avatar: 'avatar-1',
  phone: true,
  tokens,
  timeline: years.map((year) => ({ year, title: `T${year}`, artist: `A${year}` })),
  stats: { steals: 0, right: 0 },
});
const ACTIVE = player('Kasia', 3, [1977, 1983, 1992]);
const WINDOW: StealWindow = {
  remainingMs: 5_000,
  frozen: false,
  durationMs: 10_000,
  confirmedSelections: [],
  thief: null,
  passed: [],
};
const byId = (host: HTMLElement, id: string) => host.querySelector(`[data-testid="${id}"]`);

const show = (node: React.ReactNode): HTMLElement => {
  const host = document.createElement('div');
  document.body.append(host);
  act(() => createRoot(host).render(node));

  return host;
};

describe('StealOffer', () => {
  const offer = (canSteal: boolean, steal: Partial<StealWindow> = {}) =>
    show(
      <StealOffer
        t={t}
        playerKey="x"
        canSteal={canSteal}
        active={ACTIVE}
        confirmedSelection={2}
        steal={{ ...WINDOW, ...steal }}
      />,
    );

  it('shows who bets on which position and the "Kradnę!" button with its cost and the seconds', () => {
    const host = offer(true);
    expect(host.textContent).toContain(t.stealPlacesOn('Kasia'));
    expect(host.textContent).toContain('1983 - 1992');
    expect(host.textContent).toContain(t.stealThink);
    const button = byId(host, 'steal-button') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain(t.stealButton);
    expect(button.textContent).toContain(t.stealCost);
    expect(byId(host, 'steal-seconds')?.textContent).toContain('5');
  });

  it('names the button with the cost and the time left', () => {
    expect(byId(offer(true), 'steal-button')?.getAttribute('aria-label')).toBe(t.stealButtonLabel(5));
  });

  const drainOf = (host: HTMLElement) => {
    const button = byId(host, 'steal-button') as HTMLElement;

    return {
      window: button.style.getPropertyValue('--window'),
      spent: button.style.getPropertyValue('--spent'),
      play: button.style.getPropertyValue('--play'),
    };
  };

  it('drains by the time left in the window, not by a fixed loop', () => {
    expect(drainOf(offer(true))).toEqual({ window: '10000ms', spent: '5000ms', play: 'running' });
    expect(drainOf(offer(true, { remainingMs: 10_000 }))).toEqual({ window: '10000ms', spent: '0ms', play: 'running' });
  });

  it('stands still while the window is frozen', () => {
    expect(drainOf(offer(true, { frozen: true }))).toEqual({ window: '10000ms', spent: '5000ms', play: 'paused' });
  });

  it('starts the drain again from the time left of a new view, and not on a tick of the seconds', () => {
    jest.useFakeTimers();

    try {
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      const render = (steal: StealWindow) =>
        act(() =>
          root.render(<StealOffer t={t} playerKey="x" canSteal active={ACTIVE} confirmedSelection={2} steal={steal} />),
        );
      const drainLayer = () => host.querySelector('.drain');

      render(WINDOW);
      const first = drainLayer();
      act(() => jest.advanceTimersByTime(1_000));
      expect(byId(host, 'steal-seconds')?.textContent).toContain('4');
      expect(drainLayer()).toBe(first);

      render({ ...WINDOW, remainingMs: 3_000 });
      expect(drainLayer()).not.toBe(first);
      expect(drainOf(host)).toEqual({ window: '10000ms', spent: '7000ms', play: 'running' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('has no button when the view does not allow a steal, only the grey line', () => {
    const host = offer(false);
    expect(byId(host, 'steal-button')).toBeNull();
    expect(byId(host, 'steal-no-token')?.textContent).toBe(t.stealNoTokens);
    expect(byId(host, 'steal-pass')).toBeNull();
  });

  it('has "Nie kradnę" under the steal button when the view allows a steal', () => {
    const host = offer(true);
    const pass = byId(host, 'steal-pass') as HTMLButtonElement;
    expect(pass.textContent).toBe(t.stealPass);
    expect(byId(host, 'steal-button')?.compareDocumentPosition(pass)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

describe('StealPassed', () => {
  it('shows the active player, the wait for the reveal and no button', () => {
    const host = show(<StealPassed t={t} active={ACTIVE} />);
    expect(host.textContent).toContain(t.stealPassedTitle);
    expect(host.textContent).toContain(t.stealPassedLead);
    expect(host.querySelector('button')).toBeNull();
  });
});

const ThiefSelectionHolder = () => {
  const [position, setPosition] = useState<number | null>(null);

  return (
    <ThiefSelection
      t={t}
      playerKey="x"
      active={ACTIVE}
      activeConfirmedSelection={2}
      steal={WINDOW}
      clock={null}
      position={position}
      onPosition={setPosition}
    />
  );
};

describe('ThiefSelection', () => {
  const thiefSelection = () => show(<ThiefSelectionHolder />);

  it('names the task, shows the thief ring, the Confirmed selection of the active player with its text and no Selection on it', () => {
    const host = thiefSelection();
    expect(byId(host, 'steal-ring')?.textContent).toContain(t.thiefSelectionTitle);
    expect(byId(host, 'steal-clock')).not.toBeNull();
    expect(byId(host, 'steal-position-confirmed')?.textContent).toBe(t.activeConfirmedSelection('1983 - 1992'));
    expect(byId(host, 'steal-position-2')).toBeNull();
  });

  it('keeps "Zatwierdź" off until a free position is the Selection', () => {
    const host = thiefSelection();
    expect((byId(host, 'steal-confirm') as HTMLButtonElement).disabled).toBe(true);
    act(() => (byId(host, 'steal-position-3') as HTMLButtonElement).click());
    expect(byId(host, 'steal-position-3')?.getAttribute('aria-pressed')).toBe('true');
    expect((byId(host, 'steal-confirm') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('StealDone', () => {
  it('shows the saved steal with my place and the lost token', () => {
    const host = show(<StealDone t={t} confirmedSelection={3} active={ACTIVE} />);
    expect(byId(host, 'steal-done')?.textContent).toContain(t.stealSaved);
    expect(host.textContent).toContain(t.stealSavedLead('po 1992'));
    expect(host.textContent).toContain(t.oneTokenLost);
  });

  it('shows its own message when the time ran out without a Confirmed selection', () => {
    const host = show(<StealDone t={t} confirmedSelection={null} active={ACTIVE} />);
    expect(byId(host, 'steal-timeout')?.textContent).toContain(t.stealTimeout);
    expect(byId(host, 'steal-done')).toBeNull();
  });
});

describe('OtherSteals', () => {
  const thief = player('Tomek', 1, []);
  const screen = (steal: Partial<StealWindow>, who: PublicPlayer | null = thief) =>
    show(<OtherSteals t={t} steal={{ ...WINDOW, ...steal }} thief={who ?? undefined} />);

  it('says who steals and that the time stands still while they select', () => {
    const host = screen({ thief: { playerId: 'Tomek', selecting: true } });
    expect(byId(host, 'steal-thief')?.textContent).toContain(t.stealingName('Tomek'));
    expect(host.textContent).toContain(t.stealStill);
  });

  it('says the reveal is next once their Confirmed selection is sent', () => {
    const host = screen({
      thief: { playerId: 'Tomek', selecting: false },
      confirmedSelections: [{ playerId: 'Tomek', position: 3 }],
    });
    expect(host.textContent).toContain(t.stealingName('Tomek'));
    expect(host.textContent).toContain(t.stealSoon);
    expect(host.textContent).not.toContain(t.stealStill);
  });

  it('does not show a thief who ran out of time as stealing', () => {
    const host = screen({ thief: { playerId: 'Tomek', selecting: false } });
    expect(host.textContent).toContain(t.stealThiefTimedOut('Tomek'));
    expect(host.textContent).not.toContain(t.stealingName('Tomek'));
  });

  it('gives a generic title when the thief left the table', () => {
    expect(screen({ thief: { playerId: 'Nobody', selecting: true } }, null).textContent).toContain(t.stealSomeone);
  });
});

describe('OwnSteal', () => {
  it('asks if anyone steals and names my Confirmed selection', () => {
    const host = show(<OwnSteal t={t} me={ACTIVE} confirmedSelection={2} />);
    expect(byId(host, 'steal-others')?.textContent).toContain(t.stealOwnTitle);
    expect(host.textContent).toContain(t.stealOwnLead('1983 - 1992'));
  });
});
