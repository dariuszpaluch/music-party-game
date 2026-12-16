import { HttpError } from "../core";
import { joinLobby } from "./lobby";
import { newGame, type Card, type GameState } from "./state";
import {
  insertSorted,
  judgeAnswer,
  lockIn,
  next,
  pickGap,
  placementIsRight,
  reveal,
  setCover,
  setProblem,
  skipUnavailable,
  start,
  withTurn,
} from "./turn";

const AT = "2026-12-07T18:00:00.000Z";
/** Always the first choice: `shuffle` then turns [a, b, c] into [b, c, a]. */
const FIRST = () => 0;

const card = (n: number, year: number): Card => ({
  trackId: `track-${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  year,
});
const DECK = [
  card(1, 1977),
  card(2, 1983),
  card(3, 1992),
  card(4, 2018),
  card(5, 1990),
  card(6, 1975),
];

const lobby = (...names: string[]): GameState =>
  names.reduce((state, name, i) => {
    const result = joinLobby(state, {
      name,
      id: `p${i + 1}`,
      token: `t${i + 1}`,
      joinedAt: AT,
    });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, newGame());

const refusal = (rule: () => unknown): string => {
  try {
    rule();
  } catch (error) {
    if (error instanceof HttpError) return error.message;
    throw error;
  }
  throw new Error("not refused");
};

/** A timeline of the given years (title and artist do not matter for the rule). */
const timeline = (...years: number[]) => years.map((year) => ({ year }));

describe("placementIsRight", () => {
  it("takes any year on an empty timeline", () => {
    expect(placementIsRight([], 0, 1999)).toBe(true);
  });

  it("checks the first gap (before the oldest card)", () => {
    expect(placementIsRight(timeline(1980, 1990), 0, 1975)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990), 0, 1985)).toBe(false);
  });

  it("checks the last gap (after the newest card)", () => {
    expect(placementIsRight(timeline(1980, 1990), 2, 2001)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990), 2, 1985)).toBe(false);
  });

  it("checks a middle gap", () => {
    expect(placementIsRight(timeline(1980, 1990), 1, 1985)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990), 1, 1995)).toBe(false);
    expect(placementIsRight(timeline(1980, 1990), 1, 1970)).toBe(false);
  });

  it("takes a card with the same year just before or just after that card", () => {
    expect(placementIsRight(timeline(1980, 1990, 2000), 1, 1990)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990, 2000), 2, 1990)).toBe(true);
    expect(placementIsRight(timeline(1990), 0, 1990)).toBe(true);
    expect(placementIsRight(timeline(1990), 1, 1990)).toBe(true);
  });

  it("refuses the same year two gaps away", () => {
    expect(placementIsRight(timeline(1980, 1990, 2000), 0, 1990)).toBe(false);
    expect(placementIsRight(timeline(1980, 1990, 2000), 3, 1990)).toBe(false);
  });
});

describe("insertSorted", () => {
  it("puts the card in year order, after cards of the same year", () => {
    const cards = [
      { year: 1980, id: "a" },
      { year: 1990, id: "b" },
    ];

    expect(
      insertSorted(cards, { year: 1990, id: "c" }).map(({ id }) => id),
    ).toEqual(["a", "b", "c"]);
    expect(
      insertSorted(cards, { year: 1970, id: "d" }).map(({ id }) => id),
    ).toEqual(["d", "a", "b"]);
    expect(
      insertSorted(cards, { year: 1985, id: "e" }).map(({ id }) => id),
    ).toEqual(["a", "e", "b"]);
    expect(cards).toHaveLength(2);
  });
});

describe("start", () => {
  const started = start(lobby("Kasia", "Ola", "Tomek"), {
    cards: DECK,
    editions: ["aaae0001"],
    random: FIRST,
  });

  it("sets a random turn order and deals one face-up starting card per player in that order", () => {
    const table = started.table!;
    expect(started.phase).toBe("playing");
    expect(table.order).toEqual(["p2", "p3", "p1"]);
    expect(started.players.map(({ id, timeline }) => [id, timeline])).toEqual([
      ["p1", [card(3, 1992)]],
      ["p2", [card(1, 1977)]],
      ["p3", [card(2, 1983)]],
    ]);
  });

  it("starts round 1 with the first player of the order guessing the next card", () => {
    const table = started.table!;
    expect(table.round).toBe(1);
    expect(table.turnIndex).toBe(0);
    expect(table.turn).toEqual({
      id: expect.any(String),
      playerId: "p2",
      card: card(4, 2018),
      step: "guessing",
      gap: null,
      selected: null,
      outcome: null,
      cover: null,
      problem: null,
      durationMs: null,
      answer: null,
      steals: [],
      stealEndsAt: null,
      stealRemaining: null,
      stealMs: 10_000,
      thief: null,
      passed: [],
      stolenBy: null,
      autoNextStopped: false,
      ask: null,
      clock: null,
    });
    expect(table.deck).toEqual([card(5, 1990), card(6, 1975)]);
    expect(table.discard).toEqual([]);
    expect(table.editions).toEqual(["aaae0001"]);
  });

  it("refuses without players, with too few cards and when the game runs already", () => {
    expect(
      refusal(() =>
        start(newGame(), { cards: DECK, editions: [], random: FIRST }),
      ),
    ).toBe("no-players");
    expect(
      refusal(() =>
        start(lobby("Kasia", "Ola"), {
          cards: DECK.slice(0, 2),
          editions: [],
          random: FIRST,
        }),
      ),
    ).toBe("deck-empty");
    expect(
      refusal(() =>
        start(started, { cards: DECK, editions: [], random: FIRST }),
      ),
    ).toBe("already-started");
  });

  it("lets one player play alone", () => {
    expect(
      start(lobby("Kasia"), { cards: DECK, editions: [], random: FIRST }).table!
        .order,
    ).toEqual(["p1"]);
  });
});

describe("a full turn: lock-in, reveal, next", () => {
  // Order p2, p3, p1. Timelines: p1 [1992], p2 [1977], p3 [1983]. Turn cards: 2018, 1990, 1975.
  const started = start(lobby("Kasia", "Ola", "Tomek"), {
    cards: DECK,
    editions: ["aaae0001"],
    random: FIRST,
  });
  const timelineOf = (state: GameState, id: string) =>
    state.players.find((p) => p.id === id)!.timeline;

  it("keeps the card on a right gap", () => {
    const locked = lockIn(started, "p2", 1);
    expect(locked.table!.turn).toMatchObject({
      step: "guessing",
      gap: 1,
      outcome: null,
    });

    const revealed = reveal(locked);

    expect(revealed.table!.turn).toMatchObject({
      step: "revealed",
      gap: 1,
      outcome: "right",
    });
    expect(timelineOf(revealed, "p2")).toEqual([card(1, 1977), card(4, 2018)]);
    expect(revealed.table!.discard).toEqual([]);
  });

  it("puts a same-year card exactly into the locked gap", () => {
    const sameYear = start(lobby("Kasia"), {
      cards: [card(1, 1990), card(2, 1990)],
      editions: [],
      random: FIRST,
    });

    expect(timelineOf(reveal(lockIn(sameYear, "p1", 0)), "p1")).toEqual([
      card(2, 1990),
      card(1, 1990),
    ]);
  });

  it("discards the card on a wrong gap", () => {
    const revealed = reveal(lockIn(started, "p2", 0));

    expect(revealed.table!.turn.outcome).toBe("wrong");
    expect(timelineOf(revealed, "p2")).toEqual([card(1, 1977)]);
    expect(revealed.table!.discard).toEqual([card(4, 2018)]);
  });

  it('gives the next player a new card on "Next", and a new round after the last player', () => {
    const second = next(reveal(lockIn(started, "p2", 1)));
    expect(second.table).toMatchObject({ turnIndex: 1, round: 1 });
    expect(second.table!.turn).toMatchObject({
      playerId: "p3",
      card: card(5, 1990),
      step: "guessing",
      gap: null,
    });

    const third = next(reveal(lockIn(second, "p3", 0)));
    expect(third.table!.turn).toMatchObject({
      playerId: "p1",
      card: card(6, 1975),
    });
    expect(timelineOf(third, "p3")).toEqual([card(2, 1983)]);
    expect(third.table!.discard).toEqual([card(5, 1990)]);

    const revealedThird = reveal(lockIn(third, "p1", 0));
    expect(timelineOf(revealedThird, "p1")).toEqual([
      card(6, 1975),
      card(3, 1992),
    ]);
    // The deck is used up: "Next" ends the game
    expect(next(revealedThird).phase).toBe("ended");
    const longer = start(lobby("Kasia", "Ola", "Tomek"), {
      cards: [...DECK, card(7, 2001)],
      editions: [],
      random: FIRST,
    });
    const round2 = [0, 1, 2].reduce(
      (state) => next(reveal(lockIn(state, state.table!.turn.playerId, 0))),
      longer,
    );
    expect(round2.table).toMatchObject({
      turnIndex: 0,
      round: 2,
      turn: { playerId: "p2", card: card(7, 2001) },
    });
  });

  it("refuses moves out of turn", () => {
    expect(refusal(() => lockIn(newGame(), "p1", 0))).toBe("not-playing");
    expect(refusal(() => lockIn(started, "p1", 0))).toBe("not-your-turn");
    expect(refusal(() => lockIn(started, "p2", 2))).toBe("bad-gap");
    expect(refusal(() => lockIn(started, "p2", -1))).toBe("bad-gap");
    expect(refusal(() => reveal(started))).toBe("not-your-turn");
    expect(refusal(() => next(started))).toBe("not-revealed");
    const revealed = reveal(lockIn(started, "p2", 1));
    expect(refusal(() => lockIn(revealed, "p2", 0))).toBe("not-your-turn");
    expect(refusal(() => reveal(revealed))).toBe("not-your-turn");
  });

  it("records the picked gap (the title step), lets the player change it, and keeps it at the lock-in", () => {
    const picked = pickGap(started, "p2", 1);
    expect(picked.table!.turn).toMatchObject({ gap: 1, step: "guessing" });
    expect(pickGap(picked, "p2", 0).table!.turn.gap).toBe(0);

    expect(
      lockIn(picked, "p2", 1, { title: "Abc", artist: "" }).table!.turn,
    ).toMatchObject({
      gap: 1,
      answer: { title: "Abc" },
    });
  });

  it("refuses a pick out of turn, off the timeline or after the turn left the guess", () => {
    expect(refusal(() => pickGap(started, "p1", 0))).toBe("not-your-turn");
    expect(refusal(() => pickGap(started, "p2", 2))).toBe("bad-gap");
    expect(
      refusal(() => pickGap(reveal(lockIn(started, "p2", 1)), "p2", 0)),
    ).toBe("not-your-turn");
  });
});

describe("the deadline of the gap pick", () => {
  const clocked = (endsAt: number | null): GameState => {
    const state = start(lobby("Kasia", "Ola"), {
      cards: DECK,
      editions: [],
      random: FIRST,
    });
    return withTurn(state, {
      clock: {
        name: "gapPick",
        endsAt,
        leftMs: endsAt === null ? 5_000 : null,
        ms: 60_000,
      },
    });
  };

  it("accepts a lock-in and a pick before the deadline", () => {
    expect(
      lockIn(clocked(1_000), "p2", 0, undefined, 999).table!.turn.gap,
    ).toBe(0);
    expect(pickGap(clocked(1_000), "p2", 1, 999).table!.turn.gap).toBe(1);
  });

  it("refuses a lock-in and a pick at or after the deadline", () => {
    expect(
      refusal(() => lockIn(clocked(1_000), "p2", 0, undefined, 1_000)),
    ).toBe("time-over");
    expect(refusal(() => pickGap(clocked(1_000), "p2", 1, 1_001))).toBe(
      "time-over",
    );
  });

  it("does not refuse on a paused clock, with no clock or without a time", () => {
    expect(
      lockIn(clocked(null), "p2", 0, undefined, 9_999).table!.turn.gap,
    ).toBe(0);
    expect(lockIn(clocked(1_000), "p2", 0).table!.turn.gap).toBe(0);
  });
});

describe("song problems and the cover", () => {
  const started = start(lobby("Kasia", "Ola"), {
    cards: DECK,
    editions: [],
    random: FIRST,
  });
  // Order p2, p1; the turn card is card 3, the deck holds 4, 5, 6

  it("skips a track Spotify cannot play: the card is discarded and the same player gets the next one, free", () => {
    const skipped = skipUnavailable(
      setProblem(started, "track-3", "speaker-offline"),
      "track-3",
    );

    expect(skipped.table!.turn).toMatchObject({
      playerId: "p2",
      card: card(4, 2018),
      step: "guessing",
      problem: null,
    });
    expect(skipped.table!.discard).toEqual([card(3, 1992)]);
    expect(skipped.table!.deck).toEqual([card(5, 1990), card(6, 1975)]);
    expect(skipped.table!.turnIndex).toBe(0);
  });

  it("ignores a skip or a problem for a card that is not the current one any more", () => {
    expect(skipUnavailable(started, "track-1")).toBe(started);
    expect(setProblem(started, "track-1", "failed")).toBe(started);
    expect(setCover(started, "track-1", "https://i.scdn.co/x")).toBe(started);
  });

  it("keeps the card and shows the problem when the deck has no card left to swap in", () => {
    const lastCard = start(lobby("Kasia", "Ola"), {
      cards: DECK.slice(0, 3),
      editions: [],
      random: FIRST,
    });

    const stuck = skipUnavailable(lastCard, "track-3");

    expect(stuck.table!.turn).toMatchObject({
      card: card(3, 1992),
      problem: "track-unavailable",
    });
  });

  it("records why the song does not play and clears it", () => {
    const failing = setProblem(started, "track-3", "speaker-offline");
    expect(failing.table!.turn.problem).toBe("speaker-offline");
    expect(setProblem(failing, "track-3", null).table!.turn.problem).toBeNull();
  });

  it("adds the cover only after the reveal", () => {
    expect(setCover(started, "track-3", "https://i.scdn.co/x")).toBe(started);
    const revealed = reveal(lockIn(started, "p2", 0));
    expect(
      setCover(revealed, "track-3", "https://i.scdn.co/x").table!.turn.cover,
    ).toBe("https://i.scdn.co/x");
  });
});

describe("tokens and the title and artist answer", () => {
  // Order p2, p3, p1; the first turn is p2's with the card "Song 4" by "Artist 4"
  const started = start(lobby("Kasia", "Ola", "Tomek"), {
    cards: DECK,
    editions: [],
    random: FIRST,
  });
  const right = { title: "song 4", artist: "ARTIST 4" };
  const tokensOf = (state: GameState, id: string) =>
    state.players.find((p) => p.id === id)!.tokens;
  /** The state with p2 at a number of tokens. */
  const withTokens = (state: GameState, tokens: number): GameState => ({
    ...state,
    players: state.players.map((player) =>
      player.id === "p2" ? { ...player, tokens } : player,
    ),
  });

  it("gives each player 2 tokens at the start and the table a target of 10", () => {
    expect(started.players.map(({ tokens }) => tokens)).toEqual([2, 2, 2]);
    expect(started.table!.target).toBe(10);
    expect(lobby("Kasia").players[0].tokens).toBe(2);
  });

  it("keeps the answer in the turn with an open verdict before the reveal", () => {
    const locked = lockIn(started, "p2", 1, {
      title: "  song 4 ",
      artist: "ARTIST 4",
    });

    expect(locked.table!.turn.answer).toEqual({
      title: "song 4",
      artist: "ARTIST 4",
      mode: "type",
      verdict: "pending",
      tokenGranted: false,
    });
    expect(tokensOf(locked, "p2")).toBe(2);
  });

  it("keeps an empty lock-in as an answer that waits for the host", () => {
    expect(lockIn(started, "p2", 1).table!.turn.answer).toMatchObject({
      title: "",
      artist: "",
      verdict: "pending",
    });
    expect(
      lockIn(started, "p2", 1, { title: " ", artist: "" }).table!.turn.answer,
    ).toMatchObject({ title: "" });
  });

  it("gives a token at once for a correct typed answer, also on a wrong gap, with no verdict for the host", () => {
    const wrongGap = reveal(lockIn(started, "p2", 0, right));

    expect(wrongGap.table!.turn.outcome).toBe("wrong");
    expect(wrongGap.table!.turn.answer).toEqual({
      title: "song 4",
      artist: "ARTIST 4",
      mode: "type",
      verdict: "given",
      tokenGranted: true,
    });
    expect(tokensOf(wrongGap, "p2")).toBe(3);
  });

  it("leaves a spoken answer to the host, with no text and no token yet", () => {
    const spoken = reveal(
      lockIn(started, "p2", 1, {
        title: "song 4",
        artist: "ARTIST 4",
        mode: "voice",
      }),
    );

    expect(spoken.table!.turn.answer).toEqual({
      title: "",
      artist: "",
      mode: "voice",
      verdict: "pending",
      tokenGranted: false,
    });
    expect(tokensOf(spoken, "p2")).toBe(2);
  });

  it("leaves a wrong, a half and an empty answer to the host, with no token yet", () => {
    const answers = [
      { title: "song 4", artist: "nobody" },
      { title: "nope", artist: "ARTIST 4" },
      undefined,
    ];

    answers.forEach((typed) => {
      const revealed = reveal(lockIn(started, "p2", 1, typed));
      expect(revealed.table!.turn.answer).toMatchObject({
        verdict: "pending",
        tokenGranted: false,
      });
      expect(tokensOf(revealed, "p2")).toBe(2);
    });
  });

  it("never goes above 5 tokens, and records that no token was given", () => {
    const revealed = reveal(lockIn(withTokens(started, 5), "p2", 1, right));

    expect(tokensOf(revealed, "p2")).toBe(5);
    expect(revealed.table!.turn.answer).toMatchObject({
      verdict: "given",
      tokenGranted: false,
    });
  });

  it('gives the token when the host says "+1 żeton" to a spoken answer, also on a wrong gap', () => {
    const spoken = reveal(
      lockIn(started, "p2", 0, { title: "", artist: "", mode: "voice" }),
    );
    const given = judgeAnswer(spoken, true);

    expect(given.table!.turn.outcome).toBe("wrong");
    expect(tokensOf(given, "p2")).toBe(3);
    expect(given.table!.turn.answer).toMatchObject({
      verdict: "given",
      tokenGranted: true,
    });
  });

  it('gives nothing when the host says "Nie"', () => {
    const none = judgeAnswer(
      reveal(lockIn(started, "p2", 1, { title: "x", artist: "y" })),
      false,
    );

    expect(tokensOf(none, "p2")).toBe(2);
    expect(none.table!.turn.answer).toMatchObject({
      verdict: "none",
      tokenGranted: false,
    });
  });

  it("does not exceed 5 when the host gives the token", () => {
    const given = judgeAnswer(
      reveal(
        lockIn(withTokens(started, 5), "p2", 1, { title: "x", artist: "y" }),
      ),
      true,
    );

    expect(tokensOf(given, "p2")).toBe(5);
    expect(given.table!.turn.answer).toMatchObject({
      verdict: "given",
      tokenGranted: false,
    });
  });

  it("decides once: a verdict is refused when the app accepted the answer or the host decided already", () => {
    const accepted = reveal(lockIn(started, "p2", 1, right));
    const decided = judgeAnswer(reveal(lockIn(started, "p2", 1)), true);

    expect(refusal(() => judgeAnswer(accepted, false))).toBe("verdict-decided");
    expect(refusal(() => judgeAnswer(decided, false))).toBe("verdict-decided");
  });

  it("refuses a verdict before the reveal and for a turn without an answer", () => {
    expect(
      refusal(() => judgeAnswer(lockIn(started, "p2", 1, right), true)),
    ).toBe("not-revealed");
    // The gap pick that ran out reveals with no answer at all
    const dropped = withTurn(reveal(lockIn(started, "p2", 1)), {
      answer: null,
    });
    expect(refusal(() => judgeAnswer(dropped, true))).toBe("no-answer");
    expect(refusal(() => judgeAnswer(newGame(), true))).toBe("not-playing");
  });
});
