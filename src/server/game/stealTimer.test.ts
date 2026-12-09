import { KvStore } from '@home/core';

import { STEAL_MS } from '../../shared/game';
import { createFakeMusic } from '../music/fakeMusic';
import { createHub } from '../realtime/hub';
import { createChangeGame, createGameDocument, type GameDocument } from './gameStore';
import { setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { newGame, type Card } from './state';
import { startSteal } from './steal';
import { createStealTimer } from './stealTimer';
import { lockIn, start } from './turn';
import { createTurnEffects } from './turnEffects';

const AT = '2026-12-07T18:00:00.000Z';
const START = 5_000_000;
const card = (n: number, year: number): Card => ({ trackId: `track-${n}`, title: `Song ${n}`, artist: 'x', year });

describe('steal timer', () => {
  let store: KvStore;
  let game: GameDocument;
  let clock: number;
  let revealCalls: number;

  /** Makes a timer over the game. A second one on the same game stands for a restart. */
  const timerOf = () => {
    const changeGame = createChangeGame(game, createHub());
    const music = createFakeMusic();
    const effects = createTurnEffects({
      game,
      changeGame,
      player: music.player,
      speaker: async () => ({ id: 's', name: 's', restricted: false, supportsVolume: false }),
      volume: async () => 50,
      guessVolume: async () => 25,
      cover: async () => null,
    });
    const realReveal = effects.revealTurn;
    effects.revealTurn = async () => {
      revealCalls += 1;
      return realReveal();
    };
    return createStealTimer({ game, changeGame, effects, now: () => clock });
  };
  const step = async () => (await game.get()).table!.turn.step;
  /** Moves the clock and the timers together. */
  const advance = async (ms: number) => {
    clock += ms;
    await jest.advanceTimersByTimeAsync(ms);
  };

  beforeEach(async () => {
    jest.useFakeTimers();
    store = new KvStore(':memory:');
    game = createGameDocument(store);
    clock = START;
    revealCalls = 0;
    const lobby = ['Kasia', 'Ola'].reduce((state, name, i) => {
      const result = joinLobby(state, { name, id: `p${i + 1}`, token: `t${i + 1}`, joinedAt: AT });
      if (!result.ok) throw new Error(result.error);
      return result.state;
    }, newGame());
    // Order p2 (Ola, active), p1
    await game.set(
      start(lobby, { cards: [card(1, 1980), card(2, 1970), card(3, 1990)], editions: [], random: () => 0 }),
    );
    await game.update((state) => startSteal(lockIn(state, 'p2', 1), clock));
  });
  afterEach(() => {
    jest.useRealTimers();
    store.close();
  });

  it('reveals when the 10 s are over, not before, and runs the reveal music', async () => {
    const timer = timerOf();
    await timer.sync();

    await advance(STEAL_MS - 1);
    expect(await step()).toBe('stealing');
    await advance(1);

    expect(await step()).toBe('revealed');
    expect(revealCalls).toBe(1);
  });

  it('stops while paused and counts the rest again after the resume', async () => {
    const timer = timerOf();
    await timer.sync();
    await advance(4_000);
    await game.update((state) => setPaused(state, true, clock));
    await timer.sync();

    await advance(60_000);
    expect(await step()).toBe('stealing');

    await game.update((state) => setPaused(state, false, clock));
    await timer.sync();
    await advance(5_999);
    expect(await step()).toBe('stealing');
    await advance(1);
    expect(await step()).toBe('revealed');
  });

  it('arms again after a restart, and reveals at once when the deadline has passed', async () => {
    clock += STEAL_MS + 3_000;

    await timerOf().sync();
    await advance(0);

    expect(await step()).toBe('revealed');
  });

  it('does nothing for a turn that is not in the window', async () => {
    await game.update((state) => ({
      ...state,
      table: { ...state.table!, turn: { ...state.table!.turn, step: 'guessing' as const } },
    }));
    await timerOf().sync();

    await advance(STEAL_MS * 2);

    expect(revealCalls).toBe(0);
  });
});
