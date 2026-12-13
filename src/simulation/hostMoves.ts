// The host's controls: pause and resume, repeat the turn, disable the song, stop the auto-advance. Time passes in two
// ways: while the game is paused (nothing may run out) and as a part of the time left (a pause then keeps a time that is
// not the full one). The pause rules of the phone moves are in their own moves (the expected answer reads `paused`),
// and a paused game gets every phone move that the game would accept if it ran (`probePaused`).
import fc from 'fast-check';
import { isDeepStrictEqual } from 'util';

import { nextDeadline } from '../server/game/clock';
import type { GameState, Table, Turn } from '../server/game/state';
import { turnIdOf } from '../server/game/views';
import { SKIP_COST, STEAL_COST, TRADE_COST } from '../shared/game';
import { toGuessing } from './endMoves';
import { checkInvariants, move, type Invariant, type Sent, type Sim, type SimCommand } from './harness';
import { claim } from './stealMoves';
import { tokensOf } from './tokenRules';
import {
  activeId,
  actorsOf,
  canSendAs,
  gapChange,
  gapOf,
  mayChooseGap,
  sendAs,
  sendGap,
  type PlayerRoute,
} from './turnMoves';
import { stackOf, undoCounts } from './undoRules';

/** The steps a pause can find the turn in: the gap pick, the title, the steal window, a thief who picks, the reveal. */
const PAUSE_STEPS = ['gapPick', 'title', 'window', 'thiefPick', 'reveal'] as const;
type PauseStep = (typeof PAUSE_STEPS)[number];

const stepCounts = (): Record<PauseStep, number> => ({ gapPick: 0, title: 0, window: 0, thiefPick: 0, reveal: 0 });
/** How often a pause and a resume changed a game in each step. The test reads them to check that every step ran. */
export const pauseCounts = stepCounts();
export const resumeCounts = stepCounts();

const PHONE_KINDS = ['select', 'pick', 'lock-in', 'claim', 'steal', 'skip', 'trade'] as const satisfies PlayerRoute[];
type PhoneKind = (typeof PHONE_KINDS)[number];

const refusalCounts = (): Record<PhoneKind, number> =>
  Object.fromEntries(PHONE_KINDS.map((kind) => [kind, 0])) as Record<PhoneKind, number>;
/** How often a phone move that the game would accept if it ran was refused in a paused game, per kind of move. The test reads it. */
export const pausedRefusals = refusalCounts();

/**
 * Resets the counts of the pauses, the resumes and the refusals of a paused game.
 */
export const resetHostCounts = (): void => {
  Object.assign(pauseCounts, stepCounts());
  Object.assign(resumeCounts, stepCounts());
  Object.assign(pausedRefusals, refusalCounts());
};

/**
 * The step of a turn, as a pause sees it.
 * @param turn - The turn.
 */
const stepOf = (turn: Turn): PauseStep => {
  if (turn.step === 'revealed') return 'reveal';
  if (turn.step === 'stealing') return turn.thief?.picking ? 'thiefPick' : 'window';
  return turn.gap === null ? 'gapPick' : 'title';
};

/**
 * The table of a running game.
 * @param state - The stored game.
 */
const playingTable = (state: GameState): Table | undefined =>
  state.phase === 'playing' ? (state.table ?? undefined) : undefined;

/**
 * Throws when the two games differ: a move that must change nothing.
 * @param before - The game before.
 * @param after - The game after.
 */
const unchanged = (before: GameState, after: GameState): void => {
  if (!isDeepStrictEqual(before, after)) throw new Error('the game changed, but the move must change nothing');
};

/**
 * What a pause must do: the game is paused, the clock of the turn and the steal window are frozen with the time they
 * had left; a thief who picks keeps the window frozen already. A game that is paused already stays as it is.
 * @param nowMs - The time of the pause.
 */
const pauseChange =
  (nowMs: number): NonNullable<Sent['changes']> =>
  (before, after) => {
    const was = before.table?.turn;
    const table = after.table;
    if (!was || !table) throw new Error('no table');
    if (before.table?.paused) return unchanged(before, after);
    if (!table.paused) throw new Error('the game is not paused');
    const { turn } = table;
    if (was.clock) {
      const left = Math.max(0, (was.clock.endsAt ?? NaN) - nowMs);
      if (turn.clock?.endsAt !== null || turn.clock.leftMs !== left)
        throw new Error(`the clock is ${JSON.stringify(turn.clock)}, not frozen with ${left} ms left`);
    }
    if (was.step === 'stealing' && !was.thief?.picking) {
      const left = Math.max(0, (was.stealEndsAt ?? NaN) - nowMs);
      if (turn.stealEndsAt !== null || turn.stealRemaining !== left)
        throw new Error(`the window is ${turn.stealEndsAt}/${turn.stealRemaining}, not frozen with ${left} ms left`);
    }
    if (stepOf(turn) !== stepOf(was))
      throw new Error(`the pause moved the turn from ${stepOf(was)} to ${stepOf(turn)}`);
    pauseCounts[stepOf(was)] += 1;
  };

/**
 * What a resume must do: the clock and the steal window run on with the time they had left, counted from now.
 * @param nowMs - The time of the resume.
 */
const resumeChange =
  (nowMs: number): NonNullable<Sent['changes']> =>
  (before, after) => {
    const was = before.table?.turn;
    const table = after.table;
    if (!was || !table) throw new Error('no table');
    if (table.paused) throw new Error('the game is still paused');
    const { turn } = table;
    if (was.clock) {
      const ends = nowMs + (was.clock.leftMs ?? NaN);
      if (turn.clock?.endsAt !== ends || turn.clock.leftMs !== null)
        throw new Error(`the clock is ${JSON.stringify(turn.clock)}, not running to ${ends}`);
    }
    if (was.step === 'stealing' && !was.thief?.picking) {
      const ends = nowMs + (was.stealRemaining ?? NaN);
      if (turn.stealEndsAt !== ends || turn.stealRemaining !== null)
        throw new Error(`the window is ${turn.stealEndsAt}/${turn.stealRemaining}, not running to ${ends}`);
    }
    if (stepOf(turn) !== stepOf(was))
      throw new Error(`the resume moved the turn from ${stepOf(was)} to ${stepOf(turn)}`);
    resumeCounts[stepOf(was)] += 1;
  };

/** A frozen clock is a paused game and a running one is not: the clocks and the steal window of the turn. */
export const clocksFollowPause: Invariant = ({ phase, table }) => {
  if (phase !== 'playing' || !table) return;
  const { turn, paused } = table;
  if (turn.clock && (turn.clock.endsAt === null) !== paused)
    throw new Error(`paused is ${paused}, but the clock ${turn.clock.name} has endsAt ${turn.clock.endsAt}`);
  if (turn.step === 'stealing' && !turn.thief?.picking && (turn.stealEndsAt === null) !== paused)
    throw new Error(`paused is ${paused}, but the steal window has stealEndsAt ${turn.stealEndsAt}`);
};

/**
 * The clock a step needs, written again here (not taken from the game): the gap pick and the title step have their
 * clocks, a thief who picks has one, a reveal has the auto-advance unless the host stopped it or a verdict waits.
 * @param turn - The turn.
 * @returns the clock name, or null.
 */
const clockNeeded = (turn: Turn): string | null => {
  if (turn.step === 'guessing') return turn.gap === null ? 'gapPick' : 'title';
  if (turn.step === 'stealing') return turn.thief?.picking ? 'thiefPick' : null;
  return turn.autoNextStopped || turn.answer?.verdict === 'pending' ? null : 'autoNext';
};

/** The turn has the clock of its step: no clock is lost, none is left from an old step, and a stopped auto-advance stays stopped. */
export const clockFitsStep: Invariant = ({ phase, table }) => {
  if (phase !== 'playing' || !table) return;
  const { turn } = table;
  if ((turn.clock?.name ?? null) !== clockNeeded(turn))
    throw new Error(`step ${turn.step} has the clock ${turn.clock?.name ?? null}, not ${clockNeeded(turn)}`);
};

/**
 * Lets a part of the time to the next deadline pass (never the whole of it): nothing runs out.
 * @param sim - The game.
 * @param state - The stored game.
 * @param quarters - How many quarters of the time left (1 to 3).
 * @returns false when no clock runs (no time passed).
 */
const passPart = async (sim: Sim, state: GameState, quarters: number): Promise<boolean> => {
  const at = nextDeadline(state);
  if (at === null) return false;
  await sim.passTime(Math.floor(((at - sim.now()) * quarters) / 4));
  return true;
};

/**
 * The host pauses: the game freezes. Any time, also twice (the second pause changes nothing). Often after a part of the
 * time of the clock has passed: the pause must keep the time that is left, not the full time.
 */
const pauseMove = fc.constantFrom(0, 0, 1, 2, 3).map((quarters) =>
  move(`pause${quarters ? 'Later' : ''}`, async (sim, state) => {
    if (quarters) await passPart(sim, state, quarters);
    return {
      res: await sim.send('/host/game/pause'),
      expect: playingTable(state) ? 'ok' : 'refused',
      changes: pauseChange(sim.now()),
    } satisfies Sent;
  }),
);

/** The host resumes a paused game: the clocks go on with the time they had left. (A game that runs is not sent: nothing to do.) */
const resumeMove = fc.constant(
  move('resume', async (sim, state) =>
    playingTable(state)?.paused
      ? ({ res: await sim.send('/host/game/resume'), expect: 'ok', changes: resumeChange(sim.now()) } satisfies Sent)
      : null,
  ),
);

/** Time passes in a paused game (up to an hour: more than any clock): no clock runs out and nothing changes. */
const timePassesPausedMove = fc.integer({ min: 1, max: 3600 }).map((seconds) =>
  move('timePassesPaused', async (sim, state) => {
    if (!playingTable(state)?.paused) return null;
    await sim.passTime(seconds * 1000);
    // A clock that has run out is applied by the timer: the clock of a paused game must not have a deadline
    if (await sim.clockRunsOut()) throw new Error('a clock ran out in a paused game');
    return { expect: 'ok', changes: unchanged } satisfies Sent;
  }),
);

/** A part (1/4 to 3/4) of the time to the next deadline passes: nothing runs out and nothing changes. */
const timePassesMove = fc
  .constantFrom(1, 2, 3)
  .map((quarters) =>
    move('timePasses', async (sim, state) =>
      (await passPart(sim, state, quarters)) ? ({ expect: 'ok', changes: unchanged } satisfies Sent) : null,
    ),
  );

/**
 * The request of a phone move that is right in every way but the pause: the right gap and answer, a challenger with
 * tokens, a thief who picks a free gap, a player with the tokens to spend. The rules are read from the stored game
 * (as the expected answers of the moves do) and written again here.
 * @param sim - The game.
 * @param state - The stored game (paused, with a table).
 * @param kind - Which move.
 * @returns the request, or null when a running game would refuse this move too (the pause would prove nothing).
 */
const phoneRequest = (sim: Sim, state: GameState, kind: PhoneKind): (() => Promise<Response>) | null => {
  const table = playingTable(state);
  if (!table) return null;
  const { turn } = table;
  const active = activeId(state);
  const others = actorsOf(sim, state).filter(({ playerId }) => playerId !== active);
  const guessing = turn.step === 'guessing';
  const gap = gapOf(state, 'right');
  const answer = { title: turn.card.title, artist: turn.card.artist };
  const challenger = others.find(({ playerId }) => tokensOf(state, playerId) >= STEAL_COST);
  // A thief the host removed has no tokens and no player: its pick would not be refused for the pause
  const thief = state.players.find(({ id }) => id === turn.thief?.playerId);
  const trader = actorsOf(sim, state).find(
    ({ playerId }) => tokensOf(state, playerId) >= TRADE_COST && !(turn.step === 'stealing' && playerId === active),
  );
  // The host plays for a player without a phone the same way, so a pause must refuse those moves too
  const via = (playerId: string, route: PhoneKind, body: object = {}) =>
    canSendAs(sim, playerId, route) ? () => sendAs(sim, state, playerId, route, body) : false;
  const requests: Record<PhoneKind, (() => Promise<Response>) | false | undefined> = {
    select: guessing && via(active, 'select', { gap }),
    pick: guessing && via(active, 'pick', { gap }),
    'lock-in': guessing && via(active, 'lock-in', { gap, ...answer }),
    claim: turn.step === 'stealing' && !turn.thief && !!challenger && via(challenger.playerId, 'claim'),
    // The gap next to the locked one: a thief may pick it
    steal: !!turn.thief?.picking && !!thief && via(thief.id, 'steal', { gap: turn.gap === 0 ? 1 : 0 }),
    skip: guessing && tokensOf(state, active) >= SKIP_COST && table.deck.length > 0 && via(active, 'skip'),
    trade: table.deck.length > 0 && !!trader && via(trader.playerId, 'trade'),
  };
  return requests[kind] || null;
};

/**
 * Sends the host's undo to a paused game (with the step that is on top): refused, because the old song would resume
 * instead of the new one starting. A game with nothing to undo has nothing to probe.
 * @param sim - The game.
 */
const probePausedUndo = async (sim: Sim): Promise<void> => {
  const top = stackOf(sim).at(-1);
  if (!top) return;
  const res = await sim.send('/host/game/undo', { move: top.move, depth: stackOf(sim).length });
  const body = await res.text();
  if (res.ok || !body.includes('paused')) throw new Error(`an undo of a paused game answered ${res.status} ${body}`);
  undoCounts.refused.paused += 1;
};

/**
 * Sends a paused game every phone move that it would accept if it ran, and counts the refusals per kind. A kind that
 * a running game would refuse too is not sent: a refusal for another reason would not show that the pause refuses.
 * @param sim - The game.
 * @param state - The stored game (paused, with a table).
 */
const probePaused = async (sim: Sim, state: GameState): Promise<void> => {
  for (const kind of PHONE_KINDS) {
    const request = phoneRequest(sim, state, kind);
    if (!request) continue;
    const res = await request();
    const body = await res.text();
    if (res.ok) throw new Error(`${kind} of a phone was accepted in a paused game`);
    if (!body.includes('paused'))
      throw new Error(`${kind} of a phone was refused in a paused game, but not for the pause: ${body}`);
    pausedRefusals[kind] += 1;
  }
  await probePausedUndo(sim);
  unchanged(state, await sim.game());
};

/** A phone sends its moves to a paused game that lasts over other moves: always refused. */
const pausedPhoneMove = fc.constant(
  move('pausedPhone', async (sim, state) => {
    if (!playingTable(state)?.paused) return null;
    await probePaused(sim, state);
    return null;
  }),
);

/**
 * A short pause, all in one move: the host pauses (often after a part of the time has passed), time passes (up to an
 * hour: no clock runs out), the phones send their moves (all refused), then the host resumes and the clocks go on with
 * the time left. A pause that lasts over other moves would take many moves of a run, and the games need them.
 * @param quarters - How many quarters of the time left pass before the pause (0 to 3).
 * @param seconds - How long the pause lasts.
 */
const pauseBreak = (quarters: number, seconds: number): SimCommand =>
  move(`pauseBreak${quarters ? 'Later' : ''}`, async (sim, state) => {
    if (!playingTable(state) || playingTable(state)?.paused) return null;
    if (quarters) await passPart(sim, state, quarters);
    const pausedAt = sim.now();
    const paused = await sim.send('/host/game/pause');
    if (!paused.ok) throw new Error(`pause answered ${paused.status} ${await paused.text()}`);
    const mid = await sim.game();
    pauseChange(pausedAt)(state, mid);
    // The rules of every move hold in the paused game too (a quick check: the views follow at the end of the move)
    await checkInvariants(mid, sim, state, true);
    await sim.passTime(seconds * 1000);
    if (await sim.clockRunsOut()) throw new Error('a clock ran out in a paused game');
    await probePaused(sim, mid);
    const resumedAt = sim.now();
    return {
      res: await sim.send('/host/game/resume'),
      expect: 'ok',
      changes: (_before, after) => resumeChange(resumedAt)(mid, after),
    } satisfies Sent;
  });

const pauseBreakMove = fc
  .record({ quarters: fc.constantFrom(0, 1, 2, 3), seconds: fc.integer({ min: 1, max: 3600 }) })
  .map(({ quarters, seconds }) => pauseBreak(quarters, seconds));

/** The active player picks the right gap: the turn goes to the title step. A turn that is not at the gap pick: nothing. */
const toTitle = move('toTitle', async (sim, state) => {
  const gap = gapOf(state, 'right');
  if (!mayChooseGap(state, gap) || state.table?.turn.gap !== null) return null;
  return {
    res: await sendGap(sim, state, 'pick', { gap }),
    expect: 'ok',
    changes: gapChange('pick', gap),
  } satisfies Sent;
});

/** The active player locks in the right gap: the steal window opens. A turn that is not guessing: nothing. */
const toWindow = move('toWindow', async (sim, state) => {
  const gap = gapOf(state, 'right');
  if (!mayChooseGap(state, gap)) return null;
  return {
    res: await sendGap(sim, state, 'lock-in', { gap }),
    expect: 'ok',
    changes: gapChange('lock-in', gap),
  } satisfies Sent;
});

const PAUSE_AT_STEPS = ['title', 'window', 'thiefPick'] as const;

/** What it takes to bring a turn to a step that random moves seldom stop at: the title step, a window, a thief who picks. */
const PREPARE: Record<(typeof PAUSE_AT_STEPS)[number], SimCommand[]> = {
  title: [toGuessing, toTitle],
  window: [toGuessing, toWindow],
  thiefPick: [toGuessing, toWindow, claim(0, true)],
};

/**
 * A short pause in a step that random moves seldom stop at (the title step, a steal window, a thief who picks): the moves that bring the turn there, then a `pauseBreak`
 * when the turn is there (a game with no steal window or with nobody who can steal never gets to a thief who picks).
 */
const pauseAtMove = fc
  .record({
    step: fc.constantFrom(...PAUSE_AT_STEPS),
    quarters: fc.constantFrom(0, 1, 2, 3),
    seconds: fc.integer({ min: 1, max: 3600 }),
  })
  .map(({ step, quarters, seconds }): SimCommand => ({
    check: () => true,
    run: async (model, sim) => {
      for (const part of PREPARE[step]) await part.run(model, sim);
      const table = playingTable(await sim.game());
      if (table && !table.paused && stepOf(table.turn) === step) await pauseBreak(quarters, seconds).run(model, sim);
    },
    toString: () => `pauseAt(${step})`,
  }));

/** The id of the turn the host screen sends with its buttons: the right one, or an old one (`stale`). */
const turnIdFor = (state: GameState, stale: boolean): string =>
  state.table && !stale ? turnIdOf(state.table.turn.card.trackId) : 'old';

/**
 * What the host's "Powtórz turę" and "Pomiń piosenkę" must do: the same player gets the next card of the deck, free,
 * with a new gap pick (a clock of the full time); the old card goes to the discard pile; tokens and timelines stay.
 * @param nowMs - The time of the move.
 */
const newSongChange =
  (nowMs: number): NonNullable<Sent['changes']> =>
  (before, after) => {
    const [was, now] = [before.table, after.table];
    if (!was || !now) throw new Error('no table');
    const [top, ...rest] = was.deck;
    const ids = (cards: readonly { trackId: string }[]) => cards.map(({ trackId }) => trackId);
    if (now.turn.card.trackId !== top?.trackId) throw new Error('the new song is not the top card of the deck');
    if (!isDeepStrictEqual(ids(now.deck), ids(rest))) throw new Error('the deck lost more than its top card');
    if (!isDeepStrictEqual(ids(now.discard), [...ids(was.discard), was.turn.card.trackId]))
      throw new Error('the old song is not the last card of the discard pile');
    if (now.turn.playerId !== was.turn.playerId || now.turn.step !== 'guessing' || now.turn.gap !== null)
      throw new Error(`the new turn is ${now.turn.playerId} in ${now.turn.step} with gap ${now.turn.gap}`);
    if (!isDeepStrictEqual(before.players, after.players)) throw new Error('a player changed: it must cost nothing');
    const { clock } = now.turn;
    if (clock?.name !== 'gapPick' || clock.endsAt !== nowMs + clock.ms)
      throw new Error(`the new turn has the clock ${JSON.stringify(clock)}, not a gap pick of the full time`);
  };

/**
 * A move that gives the active player a new song: only while the player guesses, the game runs and is not paused, the
 * deck has a card and the turn id is the one of the song in play.
 * @param label - The label of the move.
 * @param apiPath - The route of the host.
 * @param disables - Whether the song goes to the list of disabled songs.
 */
const newSongMove = (label: string, apiPath: string, disables: boolean) =>
  fc
    .record({ stale: fc.constantFrom(false, false, false, true), ready: fc.boolean() })
    .map(({ stale, ready }): SimCommand => {
      const command = move(`${label}${stale ? '(stale)' : ''}`, async (sim, state) => {
        const table = playingTable(state);
        const disabled = async (): Promise<number> =>
          (JSON.parse(await sim.read('/host/songs/disabled-count')) as { count: number }).count;
        const [nowMs, before] = [sim.now(), await disabled()];
        const res = await sim.send(apiPath, { turnId: turnIdFor(state, stale) });
        const may = !!table && !table.paused && table.turn.step === 'guessing' && table.deck.length > 0 && !stale;
        // The list of disabled songs grows by the song of the turn and only for a disable that was accepted
        const want = before + (may && disables ? 1 : 0);
        if ((await disabled()) !== want) throw new Error(`${label}: the disabled songs are not ${want}`);
        return { res, expect: may ? 'ok' : 'refused', changes: newSongChange(nowMs) } satisfies Sent;
      });
      // `ready`: first bring the turn to the gap pick, the only step where the move works
      if (!ready) return command;
      return {
        check: () => true,
        run: async (model, sim) => {
          await toGuessing.run(model, sim);
          await command.run(model, sim);
        },
        toString: () => `${command}(ready)`,
      };
    });

/**
 * "Zatrzymaj": the auto-advance of the reveal stops, nothing else changes and no move to undo is recorded. An old turn
 * id or a game that is not running is a no-op success (the host screen may be late), a turn that is not revealed is refused.
 */
const stopAutoNextMove = fc.constantFrom(false, false, false, true).map((stale) =>
  move(`stopAutoNext${stale ? '(stale)' : ''}`, async (sim, state) => {
    const table = playingTable(state);
    const res = await sim.send('/host/game/stop-auto-next', { turnId: turnIdFor(state, stale) });
    if (!table || stale) return { res, expect: 'ok', changes: unchanged } satisfies Sent;
    if (table.turn.step !== 'revealed') return { res, expect: 'refused' } satisfies Sent;
    // After the stop no clock runs: not even when the simulator's time moves on by an hour
    if (res.ok && (await sim.clockRunsOut()))
      throw new Error('a clock ran out after the host stopped the auto-advance');
    if (res.ok) await sim.passTime(60 * 60 * 1000);
    return {
      res,
      expect: 'ok',
      changes: (before, after) => {
        const stopped = { ...table, turn: { ...table.turn, autoNextStopped: true, clock: null } };
        if (!isDeepStrictEqual(after, { ...before, table: stopped }))
          throw new Error('the stop changed more than the auto-advance (or recorded an undo step)');
      },
    } satisfies Sent;
  }),
);

// Two slots of the many in a game: a paused game refuses every phone move, so long pauses and many host moves would
// leave too few turns for the games to end. A short pause is one move (`pauseBreak`); a pause over other moves is rare.
export const hostMoves: fc.Arbitrary<SimCommand>[] = [
  fc.oneof(
    { arbitrary: pauseBreakMove, weight: 4 },
    { arbitrary: pauseAtMove, weight: 2 },
    { arbitrary: pauseMove, weight: 1 },
    { arbitrary: resumeMove, weight: 3 },
  ),
  fc.oneof(
    pausedPhoneMove,
    timePassesMove,
    timePassesPausedMove,
    newSongMove('repeatTurn', '/host/game/repeat-turn', false),
    newSongMove('disableSong', '/host/game/disable-song', true),
    stopAutoNextMove,
  ),
];
