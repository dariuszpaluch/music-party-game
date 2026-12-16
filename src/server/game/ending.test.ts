import { HttpError } from "../core";
import {
  endGame,
  rankPlayers,
  restart,
  setTarget,
  targetReached,
} from "./ending";
import { joinLobby } from "./lobby";
import { skip, trade } from "./spend";
import { newGame, type Card, type GameState, type Player } from "./state";
import { lockIn, next, reveal, start } from "./turn";
import { recordUndo, undoLast } from "./undo";
import { hostView } from "./views";

const AT = "2026-12-07T18:00:00.000Z";
/** Always the first choice: `shuffle` then turns [a, b, c] into [b, c, a]. */
const FIRST = () => 0;

const card = (n: number, year: number): Card => ({
  trackId: `track-${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  year,
});
/** Years go up, so a card put at the end of a timeline is always right. */
const DECK = Array.from({ length: 30 }, (_, i) => card(i + 1, 1950 + i));

const lobby = (names: string[], target = 5): GameState =>
  names.reduce(
    (state, name, i) => {
      const result = joinLobby(state, {
        name,
        id: `p${i + 1}`,
        token: `t${i + 1}`,
        joinedAt: AT,
      });
      if (!result.ok) throw new Error(result.error);
      return result.state;
    },
    setTarget(newGame(), target),
  );

const refusal = (rule: () => unknown): string => {
  try {
    rule();
  } catch (error) {
    if (error instanceof HttpError) return error.message;
    throw error;
  }
  throw new Error("not refused");
};

/** One turn of the active player: a right gap (the end of the timeline) and "Next". */
const play = (state: GameState): GameState => {
  const table = state.table!;
  const active = state.players.find(({ id }) => id === table.turn.playerId)!;
  return reveal(lockIn(state, active.id, active.timeline.length));
};

const score = (
  state: GameState,
  id: string,
  cards: number,
  tokens: number,
): GameState => ({
  ...state,
  players: state.players.map((player) =>
    player.id === id
      ? { ...player, tokens, timeline: DECK.slice(0, cards) }
      : player,
  ),
});

const player = (id: string, cards: number, tokens: number): Player => ({
  id,
  name: id,
  color: "#fff",
  avatar: "avatar-1",
  token: id,
  joinedAt: AT,
  phone: true,
  tokens,
  timeline: DECK.slice(0, cards),
  stats: { steals: 0, right: 0 },
});

describe("the target setting", () => {
  it("starts at 10 and takes 5 to 15 in the lobby", () => {
    expect(newGame().target).toBe(10);
    expect(setTarget(newGame(), 7).target).toBe(7);
    expect(setTarget(newGame(), 2).target).toBe(5);
    expect(setTarget(newGame(), 99).target).toBe(15);
  });

  it("goes into the game and cannot change during it", () => {
    const started = start(lobby(["Kasia", "Ola"], 8), {
      cards: DECK,
      editions: [],
      random: FIRST,
    });

    expect(started.table?.target).toBe(8);
    expect(refusal(() => setTarget(started, 6))).toBe("already-started");
  });
});

describe("the end of the round", () => {
  // Target 5, players p2, p1 (order after the shuffle). Everybody starts with 1 card.
  const started = start(lobby(["Kasia", "Ola"]), {
    cards: DECK,
    editions: [],
    random: FIRST,
  });

  it("does not end the game in the middle of a round: a player at the target is not enough", () => {
    const first = play(score(started, "p2", 5, 2));
    expect(targetReached(first)).toBe(true);

    const second = next(first);

    expect(second.phase).toBe("playing");
    expect(second.table?.turn.playerId).toBe("p1");
  });

  it("ends the game when the round wraps and someone is at the target", () => {
    const second = next(play(score(started, "p2", 5, 2)));
    const ended = next(play(second));

    expect(ended.phase).toBe("ended");
    expect(ended.table?.round).toBe(1);
    expect(ended.result?.[0]).toEqual({ playerId: "p2", place: 1 });
  });

  it("starts the next round when nobody is at the target", () => {
    const second = next(play(started));
    const third = next(play(second));

    expect(third.phase).toBe("playing");
    expect(third.table?.round).toBe(2);
  });

  it("counts cards that came outside the own turn (a trade) at the wrap", () => {
    const second = next(play(started));
    // p1 has 4 cards and 3 tokens: the trade makes 5, and the own turn is wrong (the gap is before the oldest card)
    const traded = trade(score(second, "p1", 4, 3), "p1");
    const wrong = reveal(lockIn(traded, "p1", 0));

    expect(wrong.table?.turn.outcome).toBe("wrong");
    expect(wrong.players.find(({ id }) => id === "p1")?.timeline).toHaveLength(
      5,
    );
    expect(next(wrong).phase).toBe("ended");
  });

  it('ends the game at "Next" when the deck is used up, even in the middle of a round', () => {
    const small = start(lobby(["Kasia", "Ola", "Tomek"]), {
      cards: DECK.slice(0, 4),
      editions: [],
      random: FIRST,
    });

    expect(next(play(small)).phase).toBe("ended");
  });

  it("refuses every turn action after the end", () => {
    const ended = endGame(started);

    expect(refusal(() => next(ended))).toBe("not-playing");
    expect(refusal(() => trade(score(ended, "p1", 1, 5), "p1"))).toBe(
      "not-playing",
    );
    expect(refusal(() => skip(ended, "p2"))).toBe("not-playing");
  });
});

describe("the tie-break", () => {
  /** Plays the turns of a round until the round counter or the phase changes; every turn is right. */
  const finishRound = (state: GameState): GameState => {
    let current = state;
    const round = current.table!.round;
    while (current.phase === "playing" && current.table!.round === round)
      current = next(play(current));
    return current;
  };
  /** Three players at 4 cards: p1 and p2 with 2 tokens, p3 behind. Each gets one more card in the round. */
  const tied = (cards = DECK) => {
    const started = start(lobby(["Kasia", "Ola", "Tomek"]), {
      cards,
      editions: [],
      random: FIRST,
    });
    return ["p1", "p2"].reduce(
      (state, id) => score(state, id, 4, 2),
      score(started, "p3", 1, 2),
    );
  };

  it("does not start when the leaders have the same cards but other tokens", () => {
    const state = score(tied(), "p2", 4, 3);
    const ended = finishRound(state);

    expect(ended.phase).toBe("ended");
    expect(ended.result?.filter(({ place }) => place === 1)).toEqual([
      { playerId: "p2", place: 1 },
    ]);
  });

  it("lets only the tied leaders play extra turns, again until one leads", () => {
    const second = finishRound(tied());

    expect(second.phase).toBe("playing");
    expect(second.table?.tieBreak?.slice().sort()).toEqual(["p1", "p2"]);
    expect(second.table?.round).toBe(2);

    // Both play right: still tied, p3 never gets a turn
    const turns: string[] = [];
    let current = second;
    while (current.table?.round === 2) {
      turns.push(current.table.turn.playerId);
      current = next(play(current));
    }
    expect(turns.slice().sort()).toEqual(["p1", "p2"]);
    expect(current.table?.round).toBe(3);
    expect(current.table?.tieBreak?.slice().sort()).toEqual(["p1", "p2"]);

    // The second one guesses wrong in round 3: the first leads alone
    const first = current.table!.turn.playerId;
    const afterFirst = next(play(current));
    const wrong = reveal(
      lockIn(afterFirst, afterFirst.table!.turn.playerId, 0),
    );
    const ended = next(wrong);

    expect(ended.phase).toBe("ended");
    expect(ended.result?.find(({ place }) => place === 1)?.playerId).toBe(
      first,
    );
    expect(ended.result?.filter(({ place }) => place === 1)).toHaveLength(1);
  });

  it("shows on the host view and goes back with undo across the start of the tie-break", () => {
    let last = tied();
    for (let guard = 0; guard < 10 && last.table!.round === 1; guard += 1) {
      const revealed = play(last);
      const after = next(revealed);
      last =
        after.table!.round === 1
          ? after
          : recordUndo(revealed, "next", null, after);
    }

    expect(hostView(last).table?.tieBreak?.slice().sort()).toEqual([
      "p1",
      "p2",
    ]);
    const back = undoLast(last, 0);
    expect(back.table?.round).toBe(1);
    expect(back.table?.tieBreak).toBeNull();
    expect(hostView(back).table?.tieBreak).toBeNull();
  });

  it("keeps a shared place below 1st with no extra turns", () => {
    const started = start(lobby(["Kasia", "Ola", "Tomek", "Ala"]), {
      cards: DECK,
      editions: [],
      random: FIRST,
    });
    const state = [
      ["p1", 4, 2],
      ["p2", 3, 2],
      ["p3", 1, 2],
      ["p4", 1, 2],
    ].reduce(
      (current, [id, cards, tokens]) =>
        score(current, id as string, cards as number, tokens as number),
      started,
    );

    const ended = finishRound(state);

    expect(ended.phase).toBe("ended");
    expect(ended.result?.map(({ place }) => place)).toEqual([1, 2, 3, 3]);
  });

  it("shares 1st place when the deck runs out in the middle of a tie-break round", () => {
    // 3 starting cards + the first turn + 3 more: the tie-break round has its first turn and then no card
    const second = finishRound(tied(DECK.slice(0, 7)));
    expect(second.phase).toBe("playing");
    expect(second.table?.deck).toHaveLength(0);

    const ended = next(play(second));

    expect(ended.phase).toBe("ended");
    expect(
      ended.result
        ?.filter(({ place }) => place === 1)
        .map(({ playerId }) => playerId)
        .sort(),
    ).toEqual(["p1", "p2"]);
    expect(ended.result?.find(({ playerId }) => playerId === "p3")?.place).toBe(
      3,
    );
  });
});

describe("the ranking", () => {
  it("puts the player with most cards first", () => {
    const ranking = rankPlayers([
      player("a", 3, 5),
      player("b", 4, 0),
      player("c", 2, 2),
    ]);

    expect(ranking).toEqual([
      { playerId: "b", place: 1 },
      { playerId: "a", place: 2 },
      { playerId: "c", place: 3 },
    ]);
  });

  it("breaks a tie of cards with more tokens", () => {
    const ranking = rankPlayers([player("a", 5, 1), player("b", 5, 3)]);

    expect(ranking).toEqual([
      { playerId: "b", place: 1 },
      { playerId: "a", place: 2 },
    ]);
  });

  it("shares the place when cards and tokens are equal (1, 1, 3)", () => {
    const ranking = rankPlayers([
      player("a", 5, 2),
      player("b", 4, 4),
      player("c", 5, 2),
    ]);

    expect(ranking).toEqual([
      { playerId: "a", place: 1 },
      { playerId: "c", place: 1 },
      { playerId: "b", place: 3 },
    ]);
  });

  it("ranks the players who are left, not the removed ones", () => {
    const state = {
      ...lobby(["Kasia", "Ola"]),
      removed: [{ id: "gone", token: "x" }],
    };

    expect(endGame(state).result).toHaveLength(2);
  });
});

describe("play again", () => {
  const ended = (() => {
    const started = start(lobby(["Kasia", "Ola"]), {
      cards: DECK,
      editions: ["aaae0001"],
      random: FIRST,
    });
    const last = score(play(started), "p1", 6, 4);
    return endGame({ ...last, removed: [{ id: "gone", token: "x" }] });
  })();

  it("goes back to the lobby with the same players, fresh cards, tokens and stats, and the same target", () => {
    const lobbyAgain = restart(ended);

    expect(lobbyAgain).toMatchObject({
      phase: "lobby",
      table: null,
      result: null,
      removed: [],
      target: 5,
    });
    expect(lobbyAgain.players.map(({ id }) => id)).toEqual(["p1", "p2"]);
    lobbyAgain.players.forEach((p) =>
      expect(p).toMatchObject({
        tokens: 2,
        timeline: [],
        stats: { steals: 0, right: 0 },
      }),
    );
    expect(lobbyAgain.players[0].token).toBe("t1");
  });

  it("can start again at once", () => {
    const again = start(restart(ended), {
      cards: DECK,
      editions: [],
      random: FIRST,
    });

    expect(again.phase).toBe("playing");
    expect(again.players.every((p) => p.timeline.length === 1)).toBe(true);
  });

  it("is refused in the lobby", () => {
    expect(refusal(() => restart(lobby(["Kasia"])))).toBe("not-playing");
  });

  it("ends a running game too", () => {
    const playing = start(lobby(["Kasia", "Ola"]), {
      cards: DECK,
      editions: [],
      random: FIRST,
    });

    expect(restart(playing)).toMatchObject({
      phase: "lobby",
      table: null,
      result: null,
      undo: [],
    });
  });

  it("makes a late player a normal player", () => {
    const playing = start(lobby(["Kasia"]), {
      cards: DECK,
      editions: [],
      random: FIRST,
    });
    const joined = joinLobby(playing, {
      name: "Ola",
      id: "p2",
      token: "t2",
      joinedAt: AT,
    });
    if (!joined.ok) throw new Error(joined.error);

    expect(restart(endGame(joined.state)).players.map(({ id }) => id)).toEqual([
      "p1",
      "p2",
    ]);
  });
});

describe("after the end", () => {
  it("seats a new player without a card, as in the lobby", () => {
    const ended = endGame(
      start(lobby(["Kasia"]), { cards: DECK, editions: [], random: FIRST }),
    );
    const joined = joinLobby(ended, {
      name: "Ola",
      id: "p2",
      token: "t2",
      joinedAt: AT,
    });

    expect(joined.ok && joined.player.timeline).toEqual([]);
    expect(joined.ok && joined.state.table?.pending).toEqual([]);
  });
});
