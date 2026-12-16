import { answerAsk } from "./ask";
import { finishClocks, nextDeadline, settleClock } from "./clock";
import { setPaused } from "./hostActions";
import { joinLobby } from "./lobby";
import { setSettings } from "./settings";
import { newGame, type Card, type GameState } from "./state";
import { lockIn, pickGap, start } from "./turn";
import { recordUndo, undoLast } from "./undo";
import { hostView, playerView } from "./views";

const AT = "2026-12-07T18:00:00.000Z";
const NOW = 1_000_000;
const ASK_MS = 10_000;
const STEAL_MS = 15_000;
const card = (n: number, year: number): Card => ({
  trackId: `track-${n}`,
  title: `Song ${n}`,
  artist: "x",
  year,
});

/** Kasia (p1) and Ola (p2, active, holds 1980); Ola guesses card 3 (1990). Both have phones and 2 tokens. */
const guessing = (): GameState => {
  const lobby = ["Kasia", "Ola"].reduce((state, name, i) => {
    const result = joinLobby(state, {
      name,
      id: `p${i + 1}`,
      token: `t${i + 1}`,
      joinedAt: AT,
    });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, newGame());
  const cards = [
    card(1, 1980),
    card(2, 1970),
    card(3, 1990),
    card(4, 1960),
    card(5, 2000),
  ];
  return settleClock(
    start(lobby, { cards, editions: [], random: () => 0 }),
    NOW,
  );
};
const turnOf = (state: GameState) => state.table!.turn;
/** Ola confirms gap 1 at NOW: the ask step. */
const asking = (): GameState =>
  settleClock(pickGap(guessing(), "p2", 1, NOW), NOW);

describe('the ask step "Znasz tytuł i wykonawcę?"', () => {
  it("starts when a phone confirms its gap, with a fixed 10 s clock that no setting changes", () => {
    expect(turnOf(asking())).toMatchObject({
      step: "guessing",
      gap: 1,
      ask: "open",
      clock: { name: "ask", endsAt: NOW + ASK_MS, leftMs: null, ms: ASK_MS },
    });
    const slow = setSettings(guessing(), {
      times: { titleType: 60, titleVoice: 60, gapPick: 180 },
    });
    expect(
      turnOf(settleClock(pickGap(slow, "p2", 1, NOW), NOW)).clock?.ms,
    ).toBe(ASK_MS);
  });

  it("shows the step and its clock to the TV and to every phone", () => {
    const expected = {
      ask: "open",
      pickedGap: 1,
      clock: { name: "ask", remainingMs: 4_000, durationMs: ASK_MS },
    };
    expect(hostView(asking(), NOW + 6_000).table!.turn).toMatchObject(expected);
    expect(playerView(asking(), "p1", NOW + 6_000)).toMatchObject({
      table: { turn: expected },
    });
    expect(hostView(guessing(), NOW).table!.turn.ask).toBeNull();
  });

  it("tells the phone how long TAK gives for the title in the host mode", () => {
    expect(playerView(asking(), "p2", NOW)).toMatchObject({
      answerMode: "type",
      titleMs: 20_000,
    });
    const voice = setSettings(asking(), {
      answerMode: "voice",
      times: { titleVoice: 15 },
    });
    expect(playerView(voice, "p2", NOW)).toMatchObject({
      answerMode: "voice",
      titleMs: 15_000,
    });
  });

  it("is skipped for a seat without a phone: the title step starts as today", () => {
    const state = guessing();
    const noPhone = {
      ...state,
      players: state.players.map((p) =>
        p.id === "p2" ? { ...p, phone: false } : p,
      ),
    };

    expect(turnOf(settleClock(pickGap(noPhone, "p2", 1), NOW))).toMatchObject({
      ask: null,
      clock: { name: "title" },
    });
  });

  it("keeps the step when the player confirms another gap", () => {
    expect(
      turnOf(settleClock(pickGap(asking(), "p2", 0, NOW + 1_000), NOW + 1_000)),
    ).toMatchObject({
      gap: 0,
      ask: "open",
      clock: { name: "ask", endsAt: NOW + ASK_MS },
    });
  });

  it("TAK starts the title clock with the time of the host mode", () => {
    const yes = settleClock(
      answerAsk(asking(), "p2", true, NOW + 3_000),
      NOW + 3_000,
    );
    expect(turnOf(yes)).toMatchObject({
      step: "guessing",
      ask: "yes",
      clock: { name: "title", endsAt: NOW + 3_000 + 20_000, ms: 20_000 },
    });
    const voice = setSettings(asking(), { answerMode: "voice" });
    expect(
      turnOf(settleClock(answerAsk(voice, "p2", true, NOW), NOW)).clock?.ms,
    ).toBe(10_000);
  });

  it("NIE locks the gap in with no answer and no token, and opens the steal window at once", () => {
    const no = answerAsk(asking(), "p2", false, NOW + 2_000, STEAL_MS);

    expect(turnOf(no)).toMatchObject({
      step: "stealing",
      gap: 1,
      ask: "no",
      answer: { title: "", artist: "", verdict: "none", tokenGranted: false },
      stealEndsAt: NOW + 2_000 + STEAL_MS,
    });
    expect(turnOf(settleClock(no, NOW + 2_000)).clock).toBeNull();
    // The TV keeps "Ola nie zna tytułu" through the window
    expect(hostView(no, NOW + 2_000).table!.turn).toMatchObject({
      ask: "no",
      gap: 1,
      steal: { remainingMs: STEAL_MS },
    });
  });

  it("NIE reveals at once when nobody can steal, and the host has no verdict to give", () => {
    const state = asking();
    const broke = {
      ...state,
      players: state.players.map((p) =>
        p.id === "p1" ? { ...p, tokens: 0 } : p,
      ),
    };
    const no = answerAsk(broke, "p2", false, NOW, STEAL_MS);

    expect(turnOf(no)).toMatchObject({
      step: "revealed",
      outcome: "right",
      answer: { verdict: "none" },
    });
    expect(no.players.find(({ id }) => id === "p2")?.tokens).toBe(2);
    // No verdict waits, so the auto-advance runs
    expect(turnOf(settleClock(no, NOW)).clock?.name).toBe("autoNext");
  });

  it("runs out like NIE", () => {
    const state = asking();
    expect(finishClocks(state, NOW + ASK_MS - 1)).toBeNull();

    const done = finishClocks(state, NOW + ASK_MS, STEAL_MS)!;
    expect(done.move).toBe("ask-no");
    expect(turnOf(done.state)).toMatchObject({
      step: "stealing",
      gap: 1,
      ask: "no",
      answer: { title: "", artist: "", verdict: "none" },
      stealEndsAt: NOW + ASK_MS + STEAL_MS,
    });
  });

  it("stops its clock while paused and runs the rest after the resume", () => {
    const paused = setPaused(asking(), true, NOW + 4_000);

    expect(turnOf(paused).clock).toMatchObject({
      name: "ask",
      endsAt: null,
      leftMs: 6_000,
    });
    expect(nextDeadline(paused)).toBeNull();
    expect(finishClocks(paused, NOW + 999_999)).toBeNull();
    expect(nextDeadline(setPaused(paused, false, NOW + 50_000))).toBe(
      NOW + 56_000,
    );
  });

  it("refuses an answer from another player, outside the step, while paused and after the deadline", () => {
    expect(() => answerAsk(asking(), "p1", true, NOW)).toThrow("not-your-turn");
    expect(() => answerAsk(guessing(), "p2", true, NOW)).toThrow(
      "not-your-turn",
    );
    const yes = settleClock(answerAsk(asking(), "p2", true, NOW), NOW);
    expect(() => answerAsk(yes, "p2", false, NOW)).toThrow("not-your-turn");
    expect(() =>
      answerAsk(setPaused(asking(), true, NOW), "p2", true, NOW),
    ).toThrow("paused");
    expect(() => answerAsk(asking(), "p2", true, NOW + ASK_MS)).toThrow(
      "time-over",
    );
  });

  it("takes a lock-in sent in the step as TAK with the answer", () => {
    const locked = lockIn(
      asking(),
      "p2",
      1,
      { title: "Song 3", artist: "x" },
      NOW,
    );

    expect(turnOf(locked)).toMatchObject({
      ask: "yes",
      answer: { title: "Song 3" },
    });
  });

  it('"Cofnij ruch" takes TAK and NIE back to the question with its full time', () => {
    const state = asking();
    const yes = recordUndo(
      state,
      "ask-yes",
      "p2",
      answerAsk(state, "p2", true, NOW + 5_000),
    );
    const no = recordUndo(
      state,
      "ask-no",
      "p2",
      answerAsk(state, "p2", false, NOW + 5_000, STEAL_MS),
    );

    for (const done of [yes, no]) {
      expect(done.undo.at(-1)).toMatchObject({ player: "Ola" });
      const back = settleClock(undoLast(done, NOW + 60_000), NOW + 60_000);
      expect(turnOf(back)).toMatchObject({
        step: "guessing",
        ask: "open",
        answer: null,
        clock: { name: "ask", endsAt: NOW + 60_000 + ASK_MS },
      });
    }
  });
});
