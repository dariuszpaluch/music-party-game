import fc from "fast-check";
import { isDeepStrictEqual } from "util";

import { nextDeadline } from "../server/game/clock";
import type { GameState } from "../server/game/state";
import { toGuessing } from "./endMoves";
import {
  checkInvariants,
  disabledCount,
  move,
  type Sent,
  type Sim,
  type SimCommand,
} from "./harness";
import { probePaused, resetRefusalCounts } from "./pauseProbes";
import {
  pauseChange,
  playingTable,
  resetPauseCounts,
  resumeChange,
  stepOf,
  unchanged,
} from "./pauseRules";
import { claim } from "./stealMoves";
import {
  answerAsk,
  gapChange,
  gapOf,
  mayChooseGap,
  sendGap,
} from "./turnMoves";

export const resetHostCounts = (): void => {
  resetPauseCounts();
  resetRefusalCounts();
};

const passPart = async (
  sim: Sim,
  state: GameState,
  quarters: number,
): Promise<boolean> => {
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
  move(`pause${quarters ? "Later" : ""}`, async (sim, state) => {
    if (quarters) await passPart(sim, state, quarters);
    return {
      res: await sim.send("/host/game/pause"),
      expect: playingTable(state) ? "ok" : "refused",
      changes: pauseChange(sim.now()),
    } satisfies Sent;
  }),
);

const resumeMove = fc.constant(
  move("resume", async (sim, state) =>
    playingTable(state)?.paused
      ? ({
          res: await sim.send("/host/game/resume"),
          expect: "ok",
          changes: resumeChange(sim.now()),
        } satisfies Sent)
      : null,
  ),
);

const timePassesMove = fc
  .constantFrom(1, 2, 3)
  .map((quarters) =>
    move("timePasses", async (sim, state) =>
      (await passPart(sim, state, quarters))
        ? ({ expect: "ok", changes: unchanged } satisfies Sent)
        : null,
    ),
  );

/**
 * A short pause, all in one move: the host pauses (often after a part of the time has passed), time passes (up to an
 * hour: no clock runs out), the phones send their moves (all refused), then the host resumes and the clocks go on with
 * the time left. A pause that lasts over other moves would take many moves of a run, and the games need them.
 */
const pauseBreak = (quarters: number, seconds: number): SimCommand =>
  move(`pauseBreak${quarters ? "Later" : ""}`, async (sim, state) => {
    if (!playingTable(state) || playingTable(state)?.paused) return null;
    if (quarters) await passPart(sim, state, quarters);
    const pausedAt = sim.now();
    const paused = await sim.send("/host/game/pause");
    if (!paused.ok)
      throw new Error(`pause answered ${paused.status} ${await paused.text()}`);
    const mid = await sim.game();
    pauseChange(pausedAt)(state, mid);
    // The rules of every move hold in the paused game too (a quick check: the views follow at the end of the move)
    await checkInvariants(mid, sim, state, true);
    await sim.passTime(seconds * 1000);
    if (await sim.clockRunsOut())
      throw new Error("a clock ran out in a paused game");
    await probePaused(sim, mid);
    const resumedAt = sim.now();
    return {
      res: await sim.send("/host/game/resume"),
      expect: "ok",
      changes: (_before, after) => resumeChange(resumedAt)(mid, after),
    } satisfies Sent;
  });

const pauseBreakMove = fc
  .record({
    quarters: fc.constantFrom(0, 1, 2, 3),
    seconds: fc.integer({ min: 1, max: 3600 }),
  })
  .map(({ quarters, seconds }) => pauseBreak(quarters, seconds));

const toTitle = move("toTitle", async (sim, state) => {
  const gap = gapOf(state, "right");
  if (!mayChooseGap(state, gap) || state.table?.turn.gap !== null) return null;
  return {
    res: await sendGap(sim, state, "pick", { gap }),
    expect: "ok",
    changes: gapChange("pick", gap),
  } satisfies Sent;
});

const toWindow = move("toWindow", async (sim, state) => {
  const gap = gapOf(state, "right");
  if (!mayChooseGap(state, gap)) return null;
  return {
    res: await sendGap(sim, state, "lock-in", { gap }),
    expect: "ok",
    changes: gapChange("lock-in", gap),
  } satisfies Sent;
});

const PAUSE_AT_STEPS = ["ask", "title", "window", "thiefPick"] as const;

const PREPARE: Record<(typeof PAUSE_AT_STEPS)[number], SimCommand[]> = {
  ask: [toGuessing, toTitle],
  title: [toGuessing, toTitle, answerAsk(true, false, true)],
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
      if (table && !table.paused && stepOf(table.turn) === step)
        await pauseBreak(quarters, seconds).run(model, sim);
    },
    toString: () => `pauseAt(${step})`,
  }));

const turnIdFor = (state: GameState, stale: boolean): string =>
  state.table && !stale ? state.table.turn.id : "old";

/**
 * What the host's "Powtórz turę" and "Pomiń piosenkę" must do: the same player gets the next card of the deck, free,
 * with a new gap pick (a clock of the full time); the old card goes to the discard pile; tokens and timelines stay.
 */
const newSongChange =
  (nowMs: number): NonNullable<Sent["changes"]> =>
  (before, after) => {
    const [was, now] = [before.table, after.table];
    if (!was || !now) throw new Error("no table");
    const [top, ...rest] = was.deck;
    const ids = (cards: readonly { trackId: string }[]) =>
      cards.map(({ trackId }) => trackId);
    if (now.turn.card.trackId !== top?.trackId)
      throw new Error("the new song is not the top card of the deck");
    if (!isDeepStrictEqual(ids(now.deck), ids(rest)))
      throw new Error("the deck lost more than its top card");
    if (
      !isDeepStrictEqual(ids(now.discard), [
        ...ids(was.discard),
        was.turn.card.trackId,
      ])
    )
      throw new Error("the old song is not the last card of the discard pile");
    if (
      now.turn.playerId !== was.turn.playerId ||
      now.turn.step !== "guessing" ||
      now.turn.gap !== null
    )
      throw new Error(
        `the new turn is ${now.turn.playerId} in ${now.turn.step} with gap ${now.turn.gap}`,
      );
    if (!isDeepStrictEqual(before.players, after.players))
      throw new Error("a player changed: it must cost nothing");
    const { clock } = now.turn;
    if (clock?.name !== "gapPick" || clock.endsAt !== nowMs + clock.ms)
      throw new Error(
        `the new turn has the clock ${JSON.stringify(clock)}, not a gap pick of the full time`,
      );
  };

const newSongMove = (label: string, apiPath: string, disables: boolean) =>
  fc
    .record({
      stale: fc.constantFrom(false, false, false, true),
      ready: fc.boolean(),
    })
    .map(({ stale, ready }): SimCommand => {
      const command = move(
        `${label}${stale ? "(stale)" : ""}`,
        async (sim, state) => {
          const table = playingTable(state);
          const [nowMs, before] = [sim.now(), await disabledCount(sim)];
          const res = await sim.send(apiPath, {
            turnId: turnIdFor(state, stale),
          });
          const may =
            !!table &&
            !table.paused &&
            table.turn.step === "guessing" &&
            table.deck.length > 0 &&
            !stale;
          // The list of disabled songs grows by the song of the turn and only for a disable that was accepted
          const want = before + (may && disables ? 1 : 0);
          if ((await disabledCount(sim)) !== want)
            throw new Error(`${label}: the disabled songs are not ${want}`);
          return {
            res,
            expect: may ? "ok" : "refused",
            changes: newSongChange(nowMs),
          } satisfies Sent;
        },
      );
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
const stopAutoNextMove = fc
  .constantFrom(false, false, false, true)
  .map((stale) =>
    move(`stopAutoNext${stale ? "(stale)" : ""}`, async (sim, state) => {
      const table = playingTable(state);
      const res = await sim.send("/host/game/stop-auto-next", {
        turnId: turnIdFor(state, stale),
      });
      if (!table || stale)
        return { res, expect: "ok", changes: unchanged } satisfies Sent;
      if (table.turn.step !== "revealed")
        return { res, expect: "refused" } satisfies Sent;
      // After the stop no clock runs: not even when the simulator's time moves on by an hour
      if (res.ok && (await sim.clockRunsOut()))
        throw new Error(
          "a clock ran out after the host stopped the auto-advance",
        );
      if (res.ok) await sim.passTime(60 * 60 * 1000);
      return {
        res,
        expect: "ok",
        changes: (before, after) => {
          const stopped = {
            ...table,
            turn: { ...table.turn, autoNextStopped: true, clock: null },
          };
          if (!isDeepStrictEqual(after, { ...before, table: stopped }))
            throw new Error(
              "the stop changed more than the auto-advance (or recorded an undo step)",
            );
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
];
export const rareHostMoves: fc.Arbitrary<SimCommand>[] = [
  fc.oneof(
    timePassesMove,
    newSongMove("repeatTurn", "/host/game/repeat-turn", false),
    newSongMove("disableSong", "/host/game/disable-song", true),
    stopAutoNextMove,
  ),
];
