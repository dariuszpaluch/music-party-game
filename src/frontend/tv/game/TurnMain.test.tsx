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
