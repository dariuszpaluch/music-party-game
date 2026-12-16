import { STEAL_MS, type PlayerView } from "../../shared/game";
import { HttpError } from "../core";
import { finishClocks, settleClock } from "./clock";
import { removePlayer, setPaused } from "./hostActions";
import { joinLobby } from "./lobby";
import { trade } from "./spend";
import { newGame, type Card, type GameState, type Player } from "./state";
import {
  allPassed,
  claimSteal,
  endSteal,
  finishSteal,
  passSteal,
  startSteal,
  steal as pickAt,
  thiefTimeout,
} from "./steal";
import { lockIn, start, withTurn } from "./turn";
import { recordUndo, undoLast } from "./undo";
import { hostView, playerView } from "./views";

const AT = "2026-12-07T18:00:00.000Z";
/** Always the first choice: `shuffle` then turns [p1, p2, p3] into [p2, p3, p1]. */
const FIRST = () => 0;
const NOW = 1_000_000;

const card = (n: number, year: number): Card => ({
  trackId: `track-${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  year,
});
// Order p2, p3, p1. p2 holds 1980 and plays first with card 4 (1990); p3 holds 1970, p1 holds 2000. Deck: 5, 6.
const DECK = [
  card(1, 1980),
  card(2, 1970),
  card(3, 2000),
  card(4, 1990),
  card(5, 1960),
  card(6, 2010),
];

/**
 * A game of Ola (p2, active), Tomek (p3) and Kasia (p1), everybody with 2 tokens. The active timeline is [1980], so
 * gap 0 is wrong (1990 is later), gap 1 is right.
 */
const playing = (): GameState => {
  const lobby = ["Kasia", "Ola", "Tomek"].reduce((state, name, i) => {
    const result = joinLobby(state, {
      name,
      id: `p${i + 1}`,
      token: `t${i + 1}`,
      joinedAt: AT,
    });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, newGame());
  return start(lobby, { cards: DECK, editions: [], random: FIRST });
};

const window = (
  gap: number,
  state = playing(),
  typed?: { title: string; artist: string },
): GameState => startSteal(lockIn(state, "p2", gap, typed), NOW);

/** A game where Kasia (p1) has no phone: the window runs its full time after a thief's pick. */
const offline = (): GameState => withPlayer(playing(), "p1", { phone: false });

const withPlayer = (
  state: GameState,
  id: string,
  change: Partial<Player>,
): GameState => ({
  ...state,
  players: state.players.map((player) =>
    player.id === id ? { ...player, ...change } : player,
  ),
});
const playerOf = (state: GameState, id: string): Player =>
  state.players.find((player) => player.id === id)!;
const turnOf = (state: GameState) => state.table!.turn;

const refusal = (rule: () => unknown): string => {
  try {
    rule();
  } catch (error) {
    if (error instanceof HttpError) return error.message;
    throw error;
  }
  throw new Error("not refused");
};

/** "Kradnę!" at `at`, with the clock the app starts after every change. */
const claim = (
  state: GameState,
  playerId: string,
  at = NOW + 1_000,
): GameState => settleClock(claimSteal(state, playerId, at), at);

/** A pick at `at` (default: inside the window), by a thief who pressed at the same time. */
const steal = (
  state: GameState,
  playerId: string,
  gap: number,
  at = NOW + 1_000,
): GameState =>
  settleClock(pickAt(claim(state, playerId, at), playerId, gap, at), at);

const end = (state: GameState): GameState => finishSteal(state, NOW + STEAL_MS);

describe("the steal window", () => {
  it("opens at the lock-in with a 10 s deadline", () => {
    const open = window(1);

    expect(STEAL_MS).toBe(10_000);
    expect(turnOf(open)).toMatchObject({
      step: "stealing",
      gap: 1,
      stealEndsAt: NOW + 10_000,
      steals: [],
    });
  });

  it("reveals at once when nobody can steal (no token)", () => {
    const noTokens = withPlayer(
      withPlayer(playing(), "p1", { tokens: 0 }),
      "p3",
      { tokens: 0 },
    );

    expect(turnOf(window(1, noTokens)).step).toBe("revealed");
    // A seat without a phone can steal too: the host steals for it
    const noPhone = withPlayer(
      withPlayer(playing(), "p1", { tokens: 0 }),
      "p3",
      { phone: false },
    );
    expect(turnOf(window(1, noPhone)).step).toBe("stealing");
    // The active player's own tokens do not count
    const alone = withPlayer(withPlayer(playing(), "p1", { tokens: 0 }), "p3", {
      tokens: 0,
    });
    expect(turnOf(window(0, alone))).toMatchObject({
      step: "revealed",
      outcome: "wrong",
    });
  });

  it("does not reveal before the deadline, and reveals after it", () => {
    const open = window(1);

    expect(finishSteal(open, NOW + STEAL_MS - 1)).toBe(open);
    expect(turnOf(finishSteal(open, NOW + STEAL_MS)).step).toBe("revealed");
  });

  it("freezes on pause and gets a new deadline on resume", () => {
    const paused = setPaused(window(1), true, NOW + 4_000);

    expect(turnOf(paused)).toMatchObject({
      stealRemaining: 6_000,
      stealEndsAt: null,
    });
    expect(finishSteal(paused, NOW + 999_999)).toBe(paused);
    const resumed = setPaused(paused, false, NOW + 50_000);
    expect(turnOf(resumed)).toMatchObject({
      stealRemaining: null,
      stealEndsAt: NOW + 56_000,
    });
  });
});

describe("steal", () => {
  it("pays the token at once and records the gap", () => {
    const stolen = steal(window(1), "p3", 0);

    expect(playerOf(stolen, "p3").tokens).toBe(1);
    expect(turnOf(stolen).steals).toEqual([{ playerId: "p3", gap: 0 }]);
  });

  it("lets a late (pending) player steal", () => {
    const state = window(1);
    const late = { ...playerOf(state, "p1"), id: "p9", token: "t9" };
    const withLate: GameState = {
      ...state,
      players: [...state.players, late],
      table: { ...state.table!, pending: ["p9"] },
    };

    expect(turnOf(steal(withLate, "p9", 0)).steals).toEqual([
      { playerId: "p9", gap: 0 },
    ]);
  });

  it("refuses with a clear code", () => {
    const open = window(1);
    expect(refusal(() => steal(playing(), "p3", 0))).toBe("not-stealing");
    expect(refusal(() => steal(open, "p2", 0))).toBe("own-turn");
    expect(refusal(() => steal(open, "p3", 1))).toBe("gap-taken");
    expect(refusal(() => claim(claim(open, "p3"), "p1"))).toBe("steal-taken");
    expect(
      refusal(() =>
        pickAt(steal(window(1, offline()), "p3", 0), "p3", 0, NOW + 2_000),
      ),
    ).toBe("already-stole");
    expect(refusal(() => pickAt(claim(open, "p3"), "p1", 0, NOW + 2_000))).toBe(
      "not-thief",
    );
    expect(refusal(() => pickAt(open, "p3", 0, NOW + 2_000))).toBe("not-thief");
    expect(
      refusal(() => steal(withPlayer(open, "p3", { tokens: 0 }), "p3", 0)),
    ).toBe("no-tokens");
    expect(refusal(() => steal(open, "p3", 5))).toBe("bad-gap");
    expect(refusal(() => steal(setPaused(open, true, NOW), "p3", 0))).toBe(
      "paused",
    );
    expect(refusal(() => steal(end(open), "p3", 0))).toBe("not-stealing");
  });

  it("refuses a trade by the active player, but not by others", () => {
    const open = window(1);
    const rich = withPlayer(withPlayer(open, "p2", { tokens: 3 }), "p3", {
      tokens: 3,
    });

    expect(refusal(() => trade(rich, "p2"))).toBe("locked-in");
    expect(playerOf(trade(rich, "p3"), "p3").timeline).toHaveLength(2);
  });
});

describe("the reveal with steals", () => {
  it("keeps the card for the active player who was right; challengers still lose the token", () => {
    const revealed = end(steal(window(1), "p3", 0));

    expect(turnOf(revealed)).toMatchObject({
      outcome: "right",
      stolenBy: null,
    });
    expect(playerOf(revealed, "p2").timeline.map((c) => c.year)).toEqual([
      1980, 1990,
    ]);
    expect(playerOf(revealed, "p3")).toMatchObject({
      tokens: 1,
      stats: { steals: 0 },
    });
    expect(playerOf(revealed, "p3").timeline).toHaveLength(1);
  });

  it("gives the card to a challenger with a right gap when the active player was wrong", () => {
    // Active is wrong at gap 0; p3 steals gap 1 (right)
    const revealed = end(steal(window(0), "p3", 1));

    expect(turnOf(revealed)).toMatchObject({
      outcome: "wrong",
      stolenBy: "p3",
    });
    expect(playerOf(revealed, "p3").timeline.map((c) => c.year)).toEqual([
      1970, 1990,
    ]);
    expect(playerOf(revealed, "p3")).toMatchObject({
      tokens: 1,
      stats: { steals: 1 },
    });
    expect(playerOf(revealed, "p2").timeline).toHaveLength(1);
    expect(revealed.table!.discard).toEqual([]);
  });

  it("discards the card when the active player and every challenger were wrong", () => {
    // Timeline [1970, 1975, 2000] and card 1990: only gap 2 is right; the active player picks 0, p3 picks 3
    const longer = withPlayer(playing(), "p2", {
      timeline: [card(1, 1970), card(7, 1975), card(8, 2000)],
    });
    const revealed = end(steal(window(0, longer), "p3", 3));

    expect(turnOf(revealed)).toMatchObject({
      outcome: "wrong",
      stolenBy: null,
    });
    expect(revealed.table!.discard).toEqual([card(4, 1990)]);
    expect(playerOf(revealed, "p3").tokens).toBe(1);
    expect(playerOf(revealed, "p3").stats.steals).toBe(0);
  });

  it("counts a same-year neighbour as a right gap for a challenger", () => {
    const longer = withPlayer(playing(), "p2", {
      timeline: [card(1, 1970), card(7, 1990), card(8, 2000)],
    });
    const revealed = end(steal(window(0, longer), "p3", 1));

    expect(turnOf(revealed).stolenBy).toBe("p3");
  });

  it("keeps the title/artist token of the active player", () => {
    const revealed = end(
      steal(
        window(0, playing(), { title: "Song 4", artist: "Artist 4" }),
        "p3",
        1,
      ),
    );

    expect(playerOf(revealed, "p2").tokens).toBe(3);
  });
});

describe("the window and other changes", () => {
  it("refunds the tokens and starts the next turn when the active player is removed", () => {
    const after = removePlayer(steal(window(1, offline()), "p3", 0), "p2");

    expect(playerOf(after, "p3").tokens).toBe(2);
    expect(turnOf(after)).toMatchObject({
      step: "guessing",
      playerId: "p3",
      steals: [],
    });
    expect(after.table!.discard).toContainEqual(card(4, 1990));
  });

  it("does not refund the challengers when the active player is removed after the reveal", () => {
    const revealed = end(steal(window(1), "p3", 0));
    const after = removePlayer(revealed, "p2");

    expect(playerOf(after, "p3").tokens).toBe(1);
  });

  it('refuses "Kradnę!" after the deadline, before the timer fires', () => {
    expect(refusal(() => claim(window(1), "p3", NOW + STEAL_MS))).toBe(
      "not-stealing",
    );
  });

  it("ignores the pick of a challenger who was removed", () => {
    const after = end(removePlayer(steal(window(0, offline()), "p3", 1), "p3"));

    expect(turnOf(after)).toMatchObject({ outcome: "wrong", stolenBy: null });
    expect(after.table!.discard).toContainEqual(card(4, 1990));
  });

  it("shows the picks and the time left, and nothing of the song", () => {
    const open = steal(window(0, offline()), "p3", 1);
    const view = playerView(open, "p1", NOW + 3_000);

    expect(hostView(open, NOW + 3_000).table!.turn.steal).toEqual({
      remainingMs: 7_000,
      frozen: false,
      durationMs: 10_000,
      picks: [{ playerId: "p3", gap: 1 }],
      thief: { playerId: "p3", picking: false },
      passed: [],
    });
    for (const shown of [hostView(open), view]) {
      expect(JSON.stringify(shown)).not.toContain("track-4");
      expect(JSON.stringify(shown)).not.toContain("Song 4");
    }
    const frozen = hostView(setPaused(open, true, NOW + 4_000), NOW + 99_000)
      .table!.turn.steal;
    expect(frozen).toMatchObject({ remainingMs: 6_000, frozen: true });
  });

  it("keeps the token of a thief who has not picked yet when the active player is removed", () => {
    const after = removePlayer(claim(window(1), "p3"), "p2");

    expect(playerOf(after, "p3").tokens).toBe(2);
  });

  it("lists the picks in the reveal", () => {
    const revealed = end(steal(window(0), "p3", 1));

    expect(hostView(revealed).table!.turn.reveal).toMatchObject({
      stolenBy: "p3",
      steals: [{ playerId: "p3", gap: 1 }],
    });
  });
});

describe('"Kradnę!": the steal that stops the clock', () => {
  const T = NOW + 4_000;
  /** The window after the lock-in at NOW, then p3 presses at T. */
  const thief = (): GameState => claim(window(0, offline()), "p3", T);

  it("freezes the steal clock, starts the thief clock and pays the token", () => {
    const state = thief();

    expect(turnOf(state)).toMatchObject({
      thief: { playerId: "p3", picking: true },
      stealEndsAt: null,
      stealRemaining: 6_000,
      clock: { name: "thiefPick", endsAt: T + 10_000, ms: 10_000 },
    });
    expect(playerOf(state, "p3").tokens).toBe(1);
    const shown = hostView(state, T + 1_000).table!.turn;
    expect(shown.steal).toMatchObject({
      frozen: true,
      remainingMs: 6_000,
      thief: { playerId: "p3", picking: true },
    });
    expect(shown.clock).toMatchObject({
      name: "thiefPick",
      remainingMs: 9_000,
    });
    // The window cannot end while the thief picks
    expect(finishClocks(state, T + 9_999)).toBeNull();
  });

  it("lets only the first player steal in the window", () => {
    expect(refusal(() => claim(thief(), "p1", T + 1))).toBe("steal-taken");
    expect(refusal(() => claim(window(0), "p2"))).toBe("own-turn");
    expect(
      refusal(() => claim(withPlayer(window(0), "p1", { tokens: 0 }), "p1")),
    ).toBe("no-tokens");
  });

  it("a pick keeps the paid token, records the gap and runs the steal clock on", () => {
    const after = settleClock(pickAt(thief(), "p3", 1, T + 3_000), T + 3_000);

    expect(turnOf(after)).toMatchObject({
      steals: [{ playerId: "p3", gap: 1 }],
      thief: { playerId: "p3", picking: false },
      stealEndsAt: T + 3_000 + 6_000,
      stealRemaining: null,
      clock: null,
    });
    expect(playerOf(after, "p3").tokens).toBe(1);
    // Nobody else can steal in this window, and the thief cannot pick twice
    expect(refusal(() => claim(after, "p1", T + 4_000))).toBe("steal-taken");
    expect(refusal(() => pickAt(after, "p3", 0, T + 4_000))).toBe(
      "already-stole",
    );
    expect(turnOf(finishClocks(after, T + 3_000 + 6_000)!.state).step).toBe(
      "revealed",
    );
  });

  it("refuses a pick after the thief clock, before the timer fires", () => {
    expect(refusal(() => pickAt(thief(), "p3", 1, T + 10_000))).toBe(
      "time-over",
    );
  });

  it("a timeout takes the token for good and runs the steal clock on", () => {
    const due = finishClocks(thief(), T + 10_000)!;
    const after = settleClock(due.state, T + 10_000);

    expect(due.move).toBe("steal");
    expect(turnOf(after)).toMatchObject({
      steals: [],
      thief: { playerId: "p3", picking: false },
      stealEndsAt: T + 10_000 + 6_000,
      clock: null,
    });
    expect(playerOf(after, "p3").tokens).toBe(1);
    expect(refusal(() => claim(after, "p1", T + 11_000))).toBe("steal-taken");
    expect(refusal(() => pickAt(after, "p3", 1, T + 11_000))).toBe("time-over");
  });

  it("pause keeps the frozen steal clock and the thief clock time, and resume runs the thief clock on", () => {
    const paused = setPaused(thief(), true, T + 2_000);

    expect(turnOf(paused)).toMatchObject({
      stealEndsAt: null,
      stealRemaining: 6_000,
      clock: { endsAt: null, leftMs: 8_000 },
    });
    expect(finishClocks(paused, T + 999_999)).toBeNull();
    expect(refusal(() => pickAt(paused, "p3", 1, T + 3_000))).toBe("paused");
    const resumed = setPaused(paused, false, T + 50_000);
    expect(turnOf(resumed)).toMatchObject({
      stealEndsAt: null,
      stealRemaining: 6_000,
      clock: { endsAt: T + 58_000 },
    });
  });

  it('undo of "Kradnę!", of the pick and of the timeout restores the earlier state', () => {
    const open = window(0);
    const claimed = recordUndo(open, "steal", "p3", claim(open, "p3", T));
    const back = undoLast(claimed, T + 1_000);
    expect(playerOf(back, "p3").tokens).toBe(2);
    expect(turnOf(back)).toMatchObject({
      thief: null,
      clock: null,
      stealEndsAt: T + 1_000 + STEAL_MS,
    });

    const picked = recordUndo(
      claimed,
      "steal",
      "p3",
      settleClock(pickAt(claimed, "p3", 1, T + 1_000), T + 1_000),
    );
    const unpicked = settleClock(undoLast(picked, T + 2_000), T + 2_000);
    expect(turnOf(unpicked)).toMatchObject({
      steals: [],
      thief: { playerId: "p3", picking: true },
      stealEndsAt: null,
      stealRemaining: 6_000,
      clock: { name: "thiefPick", endsAt: T + 2_000 + 10_000 },
    });

    const timedOut = recordUndo(
      claimed,
      "steal",
      "p2",
      finishClocks(claimed, T + 10_000)!.state,
    );
    const retried = settleClock(undoLast(timedOut, T + 11_000), T + 11_000);
    expect(turnOf(retried)).toMatchObject({
      thief: { picking: true },
      clock: { name: "thiefPick" },
    });
  });
});

describe("endSteal", () => {
  it("reveals the open window now, and refuses outside it or while a thief picks", () => {
    const open = window(1);

    expect(turnOf(endSteal(open)).step).toBe("revealed");
    expect(() => endSteal(playing())).toThrow(HttpError);
    expect(() => endSteal(claimSteal(open, "p1", NOW))).toThrow(HttpError);
  });
});

describe('passSteal ("Nie kradnę")', () => {
  /** The pass of a player with the undo step the route records. */
  const pass = (
    state: GameState,
    playerId: string,
    at = NOW + 1_000,
  ): GameState =>
    recordUndo(state, "pass", playerId, passSteal(state, playerId, at));

  it("records the pass in the window and the views show it", () => {
    const passed = pass(window(1), "p3");

    expect(turnOf(passed).passed).toEqual(["p3"]);
    expect(turnOf(passed).step).toBe("stealing");
    expect(hostView(passed).table?.turn.steal?.passed).toEqual(["p3"]);
    expect(
      (playerView(passed, "p1") as PlayerView).table?.turn.steal?.passed,
    ).toEqual(["p3"]);
  });

  it("is refused outside the window, for the active player, twice, after a claim and while paused", () => {
    const open = window(1);

    expect(refusal(() => passSteal(playing(), "p3", NOW))).toBe("not-stealing");
    expect(refusal(() => passSteal(open, "p3", NOW + STEAL_MS))).toBe(
      "not-stealing",
    );
    expect(refusal(() => passSteal(open, "p2", NOW))).toBe("own-turn");
    expect(refusal(() => passSteal(open, "zz", NOW))).toBe("no-player");
    expect(
      refusal(() => passSteal(passSteal(open, "p3", NOW), "p3", NOW)),
    ).toBe("already-passed");
    expect(
      refusal(() => passSteal(claimSteal(open, "p3", NOW), "p3", NOW)),
    ).toBe("already-stole");
    expect(
      refusal(() => passSteal(setPaused(open, true, NOW), "p3", NOW)),
    ).toBe("paused");
    expect(
      refusal(() =>
        passSteal(withPlayer(open, "p3", { tokens: 0 }), "p3", NOW),
      ),
    ).toBe("no-tokens");
  });

  it('is final: a later "Kradnę!" of the same player is refused', () => {
    const passed = passSteal(window(1), "p3", NOW);

    expect(refusal(() => claimSteal(passed, "p3", NOW + 1))).toBe(
      "already-passed",
    );
    // Another player still may
    expect(turnOf(claimSteal(passed, "p1", NOW + 1)).thief?.playerId).toBe(
      "p1",
    );
  });

  it("ends the window at once when every other player passed or has no token", () => {
    const open = window(1);
    const one = passSteal(open, "p3", NOW);

    expect(allPassed(one)).toBe(false);
    expect(allPassed(passSteal(one, "p1", NOW))).toBe(true);
    // A player with 0 tokens counts as passed
    expect(
      allPassed(passSteal(withPlayer(open, "p1", { tokens: 0 }), "p3", NOW)),
    ).toBe(true);
  });

  it("runs the full time while any other seat has no phone, with or without a token", () => {
    const open = window(1, withPlayer(playing(), "p1", { phone: false }));

    expect(allPassed(passSteal(open, "p3", NOW))).toBe(false);
    expect(
      allPassed(passSteal(withPlayer(open, "p1", { tokens: 0 }), "p3", NOW)),
    ).toBe(false);
  });

  it("does not end the window while a thief picks, but ends it after the pick", () => {
    const claimed = claim(window(1), "p3");
    const passed = passSteal(claimed, "p1", NOW + 2_000);

    expect(allPassed(passed)).toBe(false);
    expect(
      allPassed(
        withTurn(passed, { thief: { playerId: "p3", picking: false } }),
      ),
    ).toBe(true);
  });

  it("ends the window after the thief pick or time-out although another player did not pass (one thief per window)", () => {
    const picked = withTurn(claim(window(1), "p3"), {
      thief: { playerId: "p3", picking: false },
    });

    expect(allPassed(picked)).toBe(true);
    expect(
      turnOf(pickAt(claim(window(1), "p3"), "p3", 0, NOW + 3_000)).step,
    ).toBe("revealed");
    expect(turnOf(thiefTimeout(claim(window(1), "p3"), NOW + 3_000)).step).toBe(
      "revealed",
    );
    expect(refusal(() => claimSteal(picked, "p1", NOW + 4_000))).toBe(
      "steal-taken",
    );
  });

  it("reveals at once when the thief picks and everybody else passed meanwhile", () => {
    const claimed = claim(window(1), "p3");
    const passed = passSteal(claimed, "p1", NOW + 2_000);

    expect(turnOf(pickAt(passed, "p3", 0, NOW + 3_000))).toMatchObject({
      step: "revealed",
      stealEndsAt: null,
    });
  });

  it("reveals at once when the thief time runs out and everybody else passed meanwhile", () => {
    const passed = passSteal(claim(window(1), "p3"), "p1", NOW + 2_000);

    expect(turnOf(thiefTimeout(passed, NOW + 3_000)).step).toBe("revealed");
  });

  it("reveals at once when the thief clock ends and everybody else passed (one undo step)", () => {
    const passed = passSteal(claim(window(1), "p3"), "p1", NOW + 2_000);
    const endsAt = turnOf(passed).clock!.endsAt!;
    const done = finishClocks(passed, endsAt)!;

    expect(done).toMatchObject({ move: "steal" });
    expect(turnOf(done.state).step).toBe("revealed");
  });

  it("keeps the window open after the thief pick while a seat without a phone has a token", () => {
    const open = window(1, withPlayer(playing(), "p1", { phone: false }));
    const picked = pickAt(claim(open, "p3"), "p3", 0, NOW + 3_000);

    expect(turnOf(picked)).toMatchObject({
      step: "stealing",
      stealEndsAt: NOW + 3_000 + STEAL_MS - 1_000,
    });
    expect(turnOf(thiefTimeout(claim(open, "p3"), NOW + 3_000)).step).toBe(
      "stealing",
    );
  });

  it("ends the window with the same reveal as the normal end", () => {
    const passed = passSteal(passSteal(window(1), "p3", NOW), "p1", NOW);

    expect(turnOf(endSteal(passed))).toMatchObject({
      step: "revealed",
      outcome: "right",
      stealEndsAt: null,
    });
  });

  it("undo of the pass that ended the window brings the window back, not yet passed by that player", () => {
    const one = passSteal(window(1), "p3", NOW);
    const ended = recordUndo(
      one,
      "pass",
      "p1",
      endSteal(passSteal(one, "p1", NOW)),
    );
    const back = undoLast(ended, NOW + 2_000);

    expect(turnOf(back)).toMatchObject({
      step: "stealing",
      passed: ["p3"],
      stealEndsAt: NOW + 2_000 + STEAL_MS,
    });
  });

  it('is undone by "Cofnij ruch"', () => {
    const open = window(1);
    const back = undoLast(pass(open, "p3"), NOW + 2_000);

    expect(turnOf(back).passed).toEqual([]);
    expect(turnOf(back).step).toBe("stealing");
  });
});
