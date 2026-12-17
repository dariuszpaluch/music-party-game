import { ASK_MS, STEAL_MS } from '../../shared/game';
import { KvStore } from '../core';
import { createFakeMusic } from '../music/fakeMusic';
import { createHub } from '../realtime/hub';
import { answerAsk } from './ask';
import { settleClock } from './clock';
import { createClockTimer, RETRY_MS } from './clockTimer';
import { createChangeGame, createGameDocument, type ChangeGame, type GameDocument } from './gameStore';
import { setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { newGame, type Card } from './state';
import { claimSteal, startSteal } from './steal';
import { lockIn, pickGap, selectGap, start } from './turn';
import { createTurnEffects } from './turnEffects';

const AT = '2026-12-07T18:00:00.000Z';
const START = 5_000_000;
const card = (n: number, year: number): Card => ({ trackId: `track-${n}`, title: `Song ${n}`, artist: 'x', year });

describe('clock timer: the steal window', () => {
  let store: KvStore;
  let game: GameDocument;
  let clock: number;
  let revealCalls: number;
  let playCalls: number;
  /** The next changes the timer makes are refused, like a change while Spotify is down. */
  let refusals: number;

  /** Makes a timer over the game. A second one on the same game stands for a restart. */
  const timerOf = () => {
    const saved = createChangeGame(game, createHub());

    // Like the app: every change starts the clock its step needs
    const changeGame: ChangeGame = async (change) => {
      if (refusals > 0) {
        refusals -= 1;

        throw new Error('spotify-failed');
      }

      return saved((state) => settleClock(change(state), clock));
    };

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
    const realPlay = effects.playTurn;

    effects.playTurn = async () => {
      playCalls += 1;

      return realPlay();
    };

    effects.revealTurn = async () => {
      revealCalls += 1;

      return realReveal();
    };

    return createClockTimer({ game, changeGame, effects, now: () => clock });
  };

  const turn = async () => (await game.get()).table!.turn;
  const step = async () => (await game.get()).table!.turn.step;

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
    playCalls = 0;
    refusals = 0;
    const lobby = ['Kasia', 'Ola'].reduce((state, name, i) => {
      const result = joinLobby(state, { name, id: `p${i + 1}`, token: `t${i + 1}`, joinedAt: AT });

      if (!result.ok) {
        throw new Error(result.error);
      }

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

  it('a thief who does not pick in 10 s loses the chance; the steal clock then runs on, also after a restart', async () => {
    // A third player with tokens and no phone: the window runs its full time after the thief
    await game.update((state) => ({
      ...state,
      players: [...state.players, { ...state.players[0], id: 'p3', token: 't3', name: 'Tomek', phone: false }],
    }));
    await advance(4_000);
    await game.update((state) => settleClock(claimSteal(state, 'p1', clock), clock));
    // A restart: the new timer arms the thief clock, not the frozen steal window
    const restarted = timerOf();
    await restarted.sync();

    await advance(9_999);
    expect((await turn()).thief).toEqual({ playerId: 'p1', picking: true });
    await advance(1);
    expect((await turn()).thief).toEqual({ playerId: 'p1', picking: false });
    expect((await turn()).steals).toEqual([]);
    expect((await game.get()).undo.at(-1)?.move).toBe('steal');
    // The steal clock had 6 s left
    await advance(5_999);
    expect(await step()).toBe('stealing');
    await advance(1);
    expect(await step()).toBe('revealed');
  });

  it('a thief who does not pick in 10 s ends the window early when nobody else can steal, with the reveal music', async () => {
    await game.update((state) => settleClock(claimSteal(state, 'p1', clock), clock));
    await timerOf().sync();

    await advance(10_000);

    expect(await step()).toBe('revealed');
    expect(revealCalls).toBe(1);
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

  describe('the gap pick and the title step', () => {
    const GAP_PICK_MS = 60_000;
    const TITLE_MS = 20_000;
    const AUTO_MS = 20_000;
    // Back to Ola's guess, with the gap-pick clock started now
    beforeEach(async () => {
      await game.update((state) => {
        const table = state.table!;
        const turn = { ...table.turn, step: 'guessing' as const, gap: null, stealEndsAt: null, clock: null };

        return settleClock({ ...state, table: { ...table, turn } }, clock);
      });
    });

    it('drops the card when the time is up, with the reveal music and an undo step', async () => {
      await timerOf().sync();

      await advance(GAP_PICK_MS - 1);
      expect(await step()).toBe('guessing');
      await advance(1);

      expect(await turn()).toMatchObject({ step: 'revealed', outcome: 'timeout' });
      expect(revealCalls).toBe(1);
      expect((await game.get()).undo.at(-1)?.move).toBe('reveal');
    });

    it('starts the next turn when the auto-advance runs out, with the music and an undo step of the host', async () => {
      await game.update((state) => ({ ...state, table: { ...state.table!, deck: [card(7, 2000), card(8, 2001)] } }));

      await timerOf().sync();
      await advance(GAP_PICK_MS);
      expect(await turn()).toMatchObject({ step: 'revealed', playerId: 'p2' });

      await advance(AUTO_MS - 1);
      expect(await turn()).toMatchObject({ step: 'revealed', playerId: 'p2' });
      await advance(1);

      expect(await turn()).toMatchObject({ step: 'guessing', playerId: 'p1', clock: { name: 'gapPick' } });
      expect(playCalls).toBe(1);
      expect((await game.get()).undo.at(-1)).toMatchObject({ move: 'next', player: null });
    });

    it('keeps the time left over a pause and a restart', async () => {
      await timerOf().sync();
      await advance(20_000);
      await game.update((state) => setPaused(state, true, clock));
      await advance(600_000);

      // A restart while paused: the new timer waits for the resume
      const restarted = timerOf();
      await restarted.sync();
      await advance(600_000);
      expect(await step()).toBe('guessing');

      await game.update((state) => setPaused(state, false, clock));
      await restarted.sync();
      await advance(39_999);
      expect(await step()).toBe('guessing');
      await advance(1);
      expect(await turn()).toMatchObject({ step: 'revealed', outcome: 'timeout' });
    });

    it('takes a selected gap as confirmed when the gap pick runs out: the ask step gets its own clock, no undo step', async () => {
      await game.update((state) => selectGap(state, 'p2', 1));
      const undoBefore = (await game.get()).undo.length;
      await timerOf().sync();

      await advance(GAP_PICK_MS);
      expect(await turn()).toMatchObject({
        step: 'guessing',
        gap: 1,
        ask: 'open',
        clock: { name: 'ask', endsAt: clock + ASK_MS },
      });
      expect(revealCalls).toBe(0);
      expect((await game.get()).undo).toHaveLength(undoBefore);

      // No answer in time is NIE: the steal window opens, and the host can undo it
      await advance(ASK_MS);
      expect(await turn()).toMatchObject({ step: 'stealing', gap: 1, ask: 'no', answer: { verdict: 'none' } });
      expect((await game.get()).undo.at(-1)).toMatchObject({ move: 'ask-no', player: 'Ola' });
    });

    it('locks the picked gap in with no answer when the title time is up, then the steal window runs', async () => {
      await game.update((state) => settleClock(answerAsk(pickGap(state, 'p2', 1), 'p2', true, clock), clock));
      await timerOf().sync();

      await advance(TITLE_MS - 1);
      expect(await turn()).toMatchObject({ step: 'guessing', gap: 1 });
      await advance(1);

      expect(await turn()).toMatchObject({
        step: 'stealing',
        gap: 1,
        answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
      });
      expect((await game.get()).undo.at(-1)?.move).toBe('lock-in');
      await advance(STEAL_MS);
      expect(await turn()).toMatchObject({ step: 'revealed' });
    });
  });
});
