/**
 * @jest-environment jsdom
 */
import { act, useState } from 'react';

import type { PublicPlayer, StealWindow } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { mount, type Mounted } from '../testing/mount';
import { makePlayer, makeTimeline } from '../testing/viewFixtures';
import { OtherSteals, OwnSteal, StealDone, StealPassed } from './StealInfo';
import { StealOffer } from './StealOffer';
import { ThiefSelection } from './ThiefSelection';

const t = DICTIONARY.pl;
const ACTIVE = makePlayer({ id: 'Kasia', timeline: makeTimeline([1977, 1983, 1992]) });
const WINDOW: StealWindow = {
  remainingMs: 5_000,
  frozen: false,
  durationMs: 10_000,
  confirmedSelections: [],
  thief: null,
  passed: [],
};
describe('StealOffer', () => {
  const offer = (canSteal: boolean, steal: Partial<StealWindow> = {}) =>
    mount(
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
    const { container, byTestId } = offer(true);
    expect(container.textContent).toContain(t.stealPlacesOn('Kasia'));
    expect(container.textContent).toContain('1983 - 1992');
    expect(container.textContent).toContain(t.stealThink);
    const button = byTestId('steal-button') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain(t.stealButton);
    expect(button.textContent).toContain(t.stealCost);
    expect(byTestId('steal-seconds')?.textContent).toContain('5');
  });

  it('names the button with the cost and the time left', () => {
    expect(offer(true).byTestId('steal-button')?.getAttribute('aria-label')).toBe(t.stealButtonLabel(5));
  });

  const drainOf = ({ byTestId }: Mounted) => {
    const button = byTestId('steal-button')!;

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
      const offerOf = (steal: StealWindow) => (
        <StealOffer t={t} playerKey="x" canSteal active={ACTIVE} confirmedSelection={2} steal={steal} />
      );
      const screen = mount(offerOf(WINDOW));
      const drainLayer = () => screen.container.querySelector('.drain');

      const first = drainLayer();
      act(() => jest.advanceTimersByTime(1_000));
      expect(screen.byTestId('steal-seconds')?.textContent).toContain('4');
      expect(drainLayer()).toBe(first);

      screen.rerender(offerOf({ ...WINDOW, remainingMs: 3_000 }));
      expect(drainLayer()).not.toBe(first);
      expect(drainOf(screen)).toEqual({ window: '10000ms', spent: '7000ms', play: 'running' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('has no button when the view does not allow a steal, only the grey line', () => {
    const { byTestId } = offer(false);
    expect(byTestId('steal-button')).toBeNull();
    expect(byTestId('steal-no-token')?.textContent).toBe(t.stealNoTokens);
    expect(byTestId('steal-pass')).toBeNull();
  });

  it('has "Nie kradnę" under the steal button when the view allows a steal', () => {
    const { byTestId } = offer(true);
    const pass = byTestId('steal-pass') as HTMLButtonElement;
    expect(pass.textContent).toBe(t.stealPass);
    expect(byTestId('steal-button')?.compareDocumentPosition(pass)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

describe('StealPassed', () => {
  it('shows the active player, the wait for the reveal and no button', () => {
    const { container } = mount(<StealPassed t={t} active={ACTIVE} />);
    expect(container.textContent).toContain(t.stealPassedTitle);
    expect(container.textContent).toContain(t.stealPassedLead);
    expect(container.querySelector('button')).toBeNull();
  });
});

const ThiefSelectionHolder = ({ active = ACTIVE }: { active?: PublicPlayer }) => {
  const [position, setPosition] = useState<number | null>(null);

  return (
    <ThiefSelection
      t={t}
      playerKey="x"
      active={active}
      activeConfirmedSelection={2}
      steal={WINDOW}
      clock={null}
      position={position}
      onPosition={setPosition}
    />
  );
};

describe('ThiefSelection', () => {
  const thiefSelection = () => mount(<ThiefSelectionHolder />);

  it('names the task, shows the thief ring, the Confirmed selection of the active player with its text and no Selection on it', () => {
    const { byTestId } = thiefSelection();
    expect(byTestId('steal-ring')?.textContent).toContain(t.thiefSelectionTitle);
    expect(byTestId('steal-clock')).not.toBeNull();
    expect(byTestId('steal-position-confirmed')?.textContent).toBe(t.activeConfirmedSelection('1983 - 1992'));
    expect(byTestId('steal-position-2')).toBeNull();
  });

  it('has no Position between Cards of the same year', () => {
    const active = { ...ACTIVE, timeline: makeTimeline([1977, 1983, 1988, 1988, 1988]) };
    const { container } = mount(<ThiefSelectionHolder active={active} />);
    const labels = [...container.querySelectorAll('[data-testid^="steal-position-"][aria-label]')];

    expect(labels.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Przed 1977',
      'Między 1977 a 1983',
      'Po 1988',
    ]);
  });

  it('keeps "Zatwierdź" off until a free position is the Selection', () => {
    const { byTestId } = thiefSelection();
    expect((byTestId('steal-confirm') as HTMLButtonElement).disabled).toBe(true);
    act(() => (byTestId('steal-position-3') as HTMLButtonElement).click());
    expect(byTestId('steal-position-3')?.getAttribute('aria-pressed')).toBe('true');
    expect((byTestId('steal-confirm') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('StealDone', () => {
  it('shows the saved steal with my place and the lost token', () => {
    const { container, byTestId } = mount(<StealDone t={t} confirmedSelection={3} active={ACTIVE} />);
    expect(byTestId('steal-done')?.textContent).toContain(t.stealSaved);
    expect(container.textContent).toContain(t.stealSavedLead('po 1992'));
    expect(container.textContent).toContain(t.oneTokenLost);
  });

  it('shows its own message when the time ran out without a Confirmed selection', () => {
    const { byTestId } = mount(<StealDone t={t} confirmedSelection={null} active={ACTIVE} />);
    expect(byTestId('steal-timeout')?.textContent).toContain(t.stealTimeout);
    expect(byTestId('steal-done')).toBeNull();
  });
});

describe('OtherSteals', () => {
  const thief = makePlayer({ id: 'Tomek' });
  const screen = (steal: Partial<StealWindow>, who: PublicPlayer | null = thief) =>
    mount(<OtherSteals t={t} steal={{ ...WINDOW, ...steal }} thief={who ?? undefined} />);

  it('says who steals and that the time stands still while they select', () => {
    const { container, byTestId } = screen({ thief: { playerId: 'Tomek', selecting: true } });
    expect(byTestId('steal-thief')?.textContent).toContain(t.stealingName('Tomek'));
    expect(container.textContent).toContain(t.stealStill);
  });

  it('says the reveal is next once their Confirmed selection is sent', () => {
    const { container } = screen({
      thief: { playerId: 'Tomek', selecting: false },
      confirmedSelections: [{ playerId: 'Tomek', position: 3 }],
    });
    expect(container.textContent).toContain(t.stealingName('Tomek'));
    expect(container.textContent).toContain(t.stealSoon);
    expect(container.textContent).not.toContain(t.stealStill);
  });

  it('does not show a thief who ran out of time as stealing', () => {
    const { container } = screen({ thief: { playerId: 'Tomek', selecting: false } });
    expect(container.textContent).toContain(t.stealThiefTimedOut('Tomek'));
    expect(container.textContent).not.toContain(t.stealingName('Tomek'));
  });

  it('gives a generic title when the thief left the table', () => {
    expect(screen({ thief: { playerId: 'Nobody', selecting: true } }, null).container.textContent).toContain(
      t.stealSomeone,
    );
  });
});

describe('OwnSteal', () => {
  it('asks if anyone steals and names my Confirmed selection', () => {
    const { container, byTestId } = mount(<OwnSteal t={t} me={ACTIVE} confirmedSelection={2} />);
    expect(byTestId('steal-others')?.textContent).toContain(t.stealOwnTitle);
    expect(container.textContent).toContain(t.stealOwnLead('1983 - 1992'));
  });
});
