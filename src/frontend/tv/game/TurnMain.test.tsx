/**
 * @jest-environment jsdom
 */
import type { StealWindow, TurnView } from '../../../shared/game';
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

describe('the place of the Thief', () => {
  const kasia = makeTvPlayer({ id: 'Kasia', timeline: makeTimeline([1987, 1988, 2008]) });
  const babcia = makeTvPlayer({ ...kasia, phone: false });
  const ola = makeTvPlayer({ id: 'Ola', color: '#ffa43a' });
  const selecting = { playerId: ola.id, selecting: true, selection: null };
  const done = { playerId: ola.id, selecting: false, selection: null };

  const shown = (steal: Partial<StealWindow>, { player = kasia, isThiefHere = true } = {}) => {
    const isSelecting = steal.thief?.selecting ?? false;
    const window: StealWindow = {
      remainingMs: 5_000,
      frozen: isSelecting,
      durationMs: 10_000,
      confirmedSelections: [],
      thief: null,
      passed: [],
      ...steal,
    };
    const clock = { name: 'thiefSelection' as const, remainingMs: 9_000, frozen: false, durationMs: 10_000 };
    const turn = makeTurn({
      playerId: player.id,
      step: 'stealing',
      position: 1,
      steal: window,
      clock: isSelecting ? clock : null,
    });
    const { container, byTestId } = mount(
      <TurnMain
        active={player}
        players={isThiefHere ? [player, ola] : [player]}
        table={makeTable({ turn })}
        nextId={ola.id}
        hostTurn={!player.phone}
        hostPlay={{ act: () => undefined, busy: false }}
      />,
    );
    const places = container.querySelectorAll<HTMLElement>(
      '[data-testid="tv-card"], [data-testid="mystery-card"], [data-testid="steal-position"]',
    );
    const place = byTestId('steal-position');

    return {
      places: [...places].map((element) => element.textContent?.match(/T(\d+)/)?.[1] ?? element.dataset.testid),
      state: place?.dataset.state,
      text: place?.textContent,
      color: place?.style.getPropertyValue('--player'),
      call: byTestId(isSelecting ? 'thief-countdown' : 'steal-countdown')?.textContent,
    };
  };

  it('is not there before the first tap, and the call says that the time stands still', () => {
    const { places, call } = shown({ thief: selecting });

    expect(places).toEqual(['1987', 'mystery-card', '1988', '2008']);
    expect(call).toContain('Czas stoi…');
  });

  it.each([
    [0, ['steal-position', '1987', 'mystery-card', '1988', '2008']],
    [2, ['1987', 'mystery-card', '1988', 'steal-position', '2008']],
    [3, ['1987', 'mystery-card', '1988', '2008', 'steal-position']],
  ])('shows a tap on Position %i there, in the colour of the Thief', (selection, places) => {
    const steal = { thief: { ...selecting, selection } };
    const place = { places, state: 'selection', text: 'Olakradnie', color: ola.color };

    expect(shown(steal)).toMatchObject({ ...place, call: expect.stringContaining('Czas stoi…') });
    expect(shown(steal, { player: babcia })).toMatchObject(place);
  });

  it('shows the confirmed Steal, and the call names the Thief', () => {
    const steal = { thief: done, confirmedSelections: [{ playerId: ola.id, position: 2 }] };

    for (const player of [kasia, babcia]) {
      expect(shown(steal, { player })).toMatchObject({
        places: ['1987', 'mystery-card', '1988', 'steal-position', '2008'],
        state: 'confirmed',
        call: expect.stringContaining('Ola kradnie'),
      });
    }
  });

  it('goes away when the time of the Thief ends, and when the host removes the Thief', () => {
    const withoutPlace = ['1987', 'mystery-card', '1988', '2008'];

    expect(shown({ thief: done })).toMatchObject({ places: withoutPlace, call: expect.stringContaining('Kradnę!') });
    expect(shown({ thief: { ...selecting, selection: 2 } }, { isThiefHere: false }).places).toEqual(withoutPlace);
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
      thief: { playerId: thief.id, selecting: true, selection: null },
      passed: [],
    };

    expect(positionsAt({ step: 'stealing', position: 0, steal })).toEqual([
      'host-position-1',
      'host-position-3',
      'host-position-4',
    ]);
  });
});
