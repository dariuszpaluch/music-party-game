/**
 * @jest-environment jsdom
 */
import type { TurnView } from '../../../shared/game';
import { mount } from '../../testing/mount';
import { makeTable, makeTimeline, makeTurn, makeTvPlayer } from '../../testing/viewFixtures';
import { TurnMain } from './TurnMain';

jest.mock('./useFlip', () => ({ useFlip: () => undefined }));

const active = makeTvPlayer({ id: 'Babcia', phone: false, timeline: makeTimeline([1987, 1988, 1988, 2008]) });
const thief = makeTvPlayer({ id: 'Dziadek', phone: false });

describe('the "?" card of a player with a phone', () => {
  const kasia = makeTvPlayer({ id: 'Kasia', timeline: makeTimeline([1987, 1988, 2008]) });

  const shownAt = (turn: Partial<TurnView>) => {
    const { container } = mount(
      <TurnMain
        active={kasia}
        players={[kasia, thief]}
        table={makeTable({ turn: makeTurn({ playerId: kasia.id, ...turn }) })}
        nextId={thief.id}
      />,
    );
    const places = [
      ...container.querySelectorAll<HTMLElement>('[data-testid="tv-card"], [data-testid="mystery-card"]'),
    ];
    const index = places.findIndex(({ dataset }) => dataset.testid === 'mystery-card');

    return {
      index,
      state: places[index]?.dataset.state,
      chip: places[index]?.querySelector('[data-testid="mystery-player"]')?.textContent,
    };
  };

  it('is not there before the first tap', () => {
    expect(shownAt({}).index).toBe(-1);
  });

  it('shows the Selection, and says that the player selects', () => {
    expect(shownAt({ selection: 2 })).toEqual({ index: 2, state: 'selection', chip: `${kasia.name} wybiera` });
  });

  it('shows the Confirmed selection with only the name, also when another tap comes after it', () => {
    const confirmed = { index: 1, state: 'confirmed', chip: kasia.name };

    expect(shownAt({ confirmedSelection: 1 })).toEqual(confirmed);
    expect(shownAt({ confirmedSelection: 1, selection: 3 })).toEqual(confirmed);
  });
});

describe('the Timeline of a Phoneless player', () => {
  const positionsAt = (turn: Partial<TurnView>): (string | undefined)[] => {
    const { container } = mount(
      <TurnMain
        active={active}
        players={[active, thief]}
        table={makeTable({ turn: makeTurn({ playerId: active.id, ...turn }) })}
        nextId={thief.id}
        hostTurn
        hostPlay={{ act: () => undefined, busy: false }}
      />,
    );

    return [...container.querySelectorAll<HTMLElement>('[data-testid^="host-position-"]')].map(
      ({ dataset }) => dataset.testid,
    );
  };

  it('has no Position between two Cards of the same year when the host selects for the player', () => {
    expect(positionsAt({})).toEqual(['host-position-0', 'host-position-1', 'host-position-3', 'host-position-4']);
  });

  it('has none there when the host selects for the Thief', () => {
    const steal = {
      remainingMs: 5_000,
      frozen: true,
      durationMs: 10_000,
      confirmedSelections: [],
      thief: { playerId: thief.id, selecting: true },
      passed: [],
    };

    expect(positionsAt({ step: 'stealing', position: 0, steal })).toEqual([
      'host-position-1',
      'host-position-3',
      'host-position-4',
    ]);
  });
});
