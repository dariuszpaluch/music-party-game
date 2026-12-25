import { ASK_MS, STEAL_MS } from '../../shared/game';
import { KvStore } from '../core';
import { createHub } from '../realtime/hub';
import { card, lobby, runningGame } from '../testing/gameFixtures';
import { answerAsk } from './ask';
import { settleClock, settleGame } from './clock';
import { createClockTimer, RETRY_MS } from './clockTimer';
import { createChangeGame, createGameDocument, type ChangeGame, type GameDocument } from './gameStore';
import { setPaused } from './hostActions';
import type { GameState, PlayingGame } from './state';
import { claimSteal, startSteal } from './steal';
import { playingGame, withTurn } from './table';
import { giveAnswer, confirmSelection, newTurn, select } from './turn';

const START = 5_000_000;

describe('clock timer: the steal window', () => {
  let store: KvStore;
  let game: GameDocument;
  let clock: number;
  let refusals: number;

  const timerOf = () => {
    const saved = createChangeGame(game, createHub());

    const changeGame: ChangeGame = async (change) => {
      if (refusals > 0) {
        refusals -= 1;

        throw new Error('spotify-failed');
      }

      return saved((state) => settleGame(change(state), clock));
    };

    return createClockTimer({ game, changeGame, now: () => clock });
  };

  const turn = async () => playingGame(await game.get()).table.turn;

  const placingAgain = (state: GameState): PlayingGame => {
    const game = playingGame(state);

    return withTurn(game, newTurn(game.table.turn.playerId, game.table.turn.card));
  };

  const step = async () => playingGame(await game.get()).table.turn.step;

  const advance = async (ms: number) => {
    clock += ms;
    await jest.advanceTimersByTimeAsync(ms);
  };

  beforeEach(async () => {
    jest.useFakeTimers();
    store = new KvStore(':memory:');
    game = createGameDocument(store);
    clock = START;
    refusals = 0;
    await game.set(runningGame(lobby('Kasia', 'Ola'), [card(1, 1980), card(2, 1970), card(3, 1990)]));
    await game.update((state) => startSteal(giveAnswer(playingGame(state), 'p2', 1), clock));
  });
  afterEach(() => {
    jest.useRealTimers();
    store.close();
  });

  it('reveals when the 10 s are over, not before', async () => {
    const timer = timerOf();
    await timer.sync();

    await advance(STEAL_MS - 1);
    expect(await step()).toBe('stealing');
    await advance(1);

    expect(await step()).toBe('revealed');
  });

  it('tries again after a refused change, so the clock does not stay stopped', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    refusals = 2;
    await timerOf().sync();

    await advance(STEAL_MS);
    expect(await step()).toBe('stealing');
    await advance(RETRY_MS);
    expect(await step()).toBe('stealing');
    await advance(RETRY_MS);
    expect(await step()).toBe('revealed');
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

  it('a thief who does not confirm in 10 s loses the chance; the steal clock then runs on, also after a restart', async () => {
    await game.update((state) => ({
      ...state,
      players: [...state.players, { ...state.players[0], id: 'p3', playerKey: 't3', name: 'Tomek', phone: false }],
    }));
    await advance(4_000);
    await game.update((state) => settleClock(claimSteal(playingGame(state), 'p1', clock), clock));
    const restarted = timerOf();
    await restarted.sync();

    await advance(9_999);
    expect(await turn()).toMatchObject({ thief: { playerId: 'p1', selecting: true, selection: null } });
    await advance(1);
    expect(await turn()).toMatchObject({ thief: { playerId: 'p1', selecting: false, selection: null }, steals: [] });
    expect((await game.get()).undo.at(-1)?.move).toBe('steal');
    await advance(5_999);
    expect(await step()).toBe('stealing');
    await advance(1);
    expect(await step()).toBe('revealed');
  });

  it('a thief who does not confirm in 10 s ends the window early when nobody else can steal', async () => {
    await game.update((state) => settleClock(claimSteal(playingGame(state), 'p1', clock), clock));
    await timerOf().sync();

    await advance(10_000);

    expect(await step()).toBe('revealed');
  });

  it('does nothing for a turn that is not in the window', async () => {
    await game.update(placingAgain);
    await timerOf().sync();

    await advance(STEAL_MS * 2);

    expect(await step()).toBe('placing');
  });

  describe('the Selection and the Answer step', () => {
    const SELECTION_MS = 60_000;
    const ANSWER_MS = 20_000;
    const AUTO_MS = 20_000;
    beforeEach(async () => {
      await game.update((state) => settleClock(placingAgain(state), clock));
    });

    it('drops the card when the time is up, with an undo step', async () => {
      await timerOf().sync();

      await advance(SELECTION_MS - 1);
      expect(await step()).toBe('placing');
      await advance(1);

      expect(await turn()).toMatchObject({ step: 'revealed', outcome: 'timeout' });
      expect((await game.get()).undo.at(-1)?.move).toBe('reveal');
    });

    it('starts the next turn when the auto-advance runs out, with an undo step of the host', async () => {
      await game.update((state) => {
        const started = playingGame(state);

        return { ...started, table: { ...started.table, deck: [card(7, 2000), card(8, 2001)] } };
      });

      await timerOf().sync();
      await advance(SELECTION_MS);
      expect(await turn()).toMatchObject({ step: 'revealed', playerId: 'p2' });

      await advance(AUTO_MS - 1);
      expect(await turn()).toMatchObject({ step: 'revealed', playerId: 'p2' });
      await advance(1);

      expect(await turn()).toMatchObject({ step: 'placing', playerId: 'p1', clock: { name: 'selection' } });
      expect((await game.get()).undo.at(-1)).toMatchObject({ move: 'next', player: null });
    });

    it('keeps the time left over a pause and a server restart', async () => {
      await timerOf().sync();
      await advance(20_000);
      await game.update((state) => setPaused(state, true, clock));
      await advance(600_000);

      const restarted = timerOf();
      await restarted.sync();
      await advance(600_000);
      expect(await step()).toBe('placing');

      await game.update((state) => setPaused(state, false, clock));
      await restarted.sync();
      await advance(39_999);
      expect(await step()).toBe('placing');
      await advance(1);
      expect(await turn()).toMatchObject({ step: 'revealed', outcome: 'timeout' });
    });

    it('takes a Selection as the Confirmed selection when the Selection clock runs out: the ask step gets its own clock, no undo step', async () => {
      await game.update((state) => select(playingGame(state), 'p2', 1));
      const undoBefore = (await game.get()).undo.length;
      await timerOf().sync();

      await advance(SELECTION_MS);
      expect(await turn()).toMatchObject({
        step: 'placing',
        position: 1,
        ask: 'open',
        clock: { name: 'ask', endsAt: clock + ASK_MS },
      });
      expect((await game.get()).undo).toHaveLength(undoBefore);

      await advance(ASK_MS);
      expect(await turn()).toMatchObject({ step: 'stealing', position: 1, ask: 'no', answer: { verdict: 'none' } });
      expect((await game.get()).undo.at(-1)).toMatchObject({ move: 'ask-no', player: 'Ola' });
    });

    it('confirms the Selection with no answer when the Answer step time is up, then the steal window runs', async () => {
      await game.update((state) =>
        settleClock(answerAsk(confirmSelection(playingGame(state), 'p2', 1), 'p2', true, clock), clock),
      );
      await timerOf().sync();

      await advance(ANSWER_MS - 1);
      expect(await turn()).toMatchObject({ step: 'placing', position: 1 });
      await advance(1);

      expect(await turn()).toMatchObject({
        step: 'stealing',
        position: 1,
        answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
      });
      expect((await game.get()).undo.at(-1)?.move).toBe('answer');
      await advance(STEAL_MS);
      expect(await turn()).toMatchObject({ step: 'revealed' });
    });
  });
});
