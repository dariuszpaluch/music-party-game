import {
  DEFAULT_SETTINGS,
  PLAYER_COLORS,
  type PlayerView,
} from "../../shared/game";
import { endGame } from "./ending";
import { skip } from "./spend";
import type { GameState } from "./state";
import {
  lockIn,
  newTurn,
  pickGap,
  reveal,
  selectGap,
  setCover,
  setDuration,
  setProblem,
  start,
  withTurn,
} from "./turn";
import { recordUndo } from "./undo";
import { hostView, playerView } from "./views";

const AT = "2026-12-07T18:00:00.000Z";
const STATE: GameState = {
  phase: "lobby",
  target: 10,
  settings: DEFAULT_SETTINGS,
  result: null,
  undo: [],
  players: [
    {
      id: "p1",
      name: "Kasia",
      color: PLAYER_COLORS[0],
      avatar: "avatar-1",
      token: "secret-1",
      joinedAt: AT,
      phone: true,
      tokens: 2,
      timeline: [],
      stats: { steals: 0, right: 0 },
    },
    {
      id: "p2",
      name: "Ola",
      color: PLAYER_COLORS[1],
      avatar: "avatar-2",
      token: "secret-2",
      joinedAt: AT,
      phone: true,
      tokens: 2,
      timeline: [],
      stats: { steals: 0, right: 0 },
    },
  ],
  removed: [],
  table: null,
};
const PUBLIC_PLAYERS = [
  {
    id: "p1",
    name: "Kasia",
    color: PLAYER_COLORS[0],
    avatar: "avatar-1",
    phone: true,
    tokens: 2,
    timeline: [],
    stats: { steals: 0, right: 0 },
  },
  {
    id: "p2",
    name: "Ola",
    color: PLAYER_COLORS[1],
    avatar: "avatar-2",
    phone: true,
    tokens: 2,
    timeline: [],
    stats: { steals: 0, right: 0 },
  },
];

/** The song of the first turn: every field is a value no other card has. */
const SECRET = {
  trackId: "SecretTrackId123",
  title: "Hidden Title",
  artist: "Hidden Artist",
  year: 1966,
};
const COVER = "https://i.scdn.co/image/hidden-cover";
const STARTERS = [
  { trackId: "start-1", title: "Baśka", artist: "Wilki", year: 1992 },
  {
    trackId: "start-2",
    title: "Kolorowe jarmarki",
    artist: "Maryla Rodowicz",
    year: 1977,
  },
];
// Order p2, p1 (random 0); p1 gets 1977... dealt in turn order: p2 Baśka, p1 Kolorowe jarmarki
const playing = start(STATE, {
  cards: [...STARTERS, SECRET],
  editions: ["aaae0001"],
  random: () => 0,
});

/** Fails when any field of the secret song is in the JSON of a view. */
const expectNoSecret = (view: unknown): void => {
  const json = JSON.stringify(view);
  [
    SECRET.trackId,
    SECRET.title,
    SECRET.artist,
    String(SECRET.year),
    COVER,
  ].forEach((secret) => expect(json).not.toContain(secret));
};

describe("views", () => {
  it("shows the host the players without their tokens", () => {
    const view = hostView(STATE);

    expect(view).toEqual({
      phase: "lobby",
      players: PUBLIC_PLAYERS,
      table: null,
      turnId: null,
      problem: null,
      songDurationMs: null,
      target: 10,
      settings: DEFAULT_SETTINGS,
      standings: null,
      undo: null,
    });
    expect(JSON.stringify(view)).not.toContain("secret");
  });

  it("shows a player their own seat and the table, without any token", () => {
    const view = playerView(STATE, "p2");

    expect(view).toEqual({
      phase: "lobby",
      answerMode: "type",
      titleMs: 20_000,
      me: PUBLIC_PLAYERS[1],
      players: PUBLIC_PLAYERS,
      table: null,
      standings: null,
      selectedGap: null,
    });
    expect(JSON.stringify(view)).not.toContain("secret");
  });

  it("has no view for a player who is not in the game", () => {
    expect(playerView(STATE, "gone")).toBeUndefined();
  });

  it("shows the timelines, the order and whose turn it is, but nothing of the song before the reveal", () => {
    const view = hostView(playing);

    expect(view.table).toEqual({
      paused: false,
      pending: [],
      round: 1,
      target: 10,
      trade: null,
      lastRound: false,
      tieBreak: null,
      order: ["p2", "p1"],
      editions: ["aaae0001"],
      turn: {
        playerId: "p2",
        step: "guessing",
        gap: null,
        pickedGap: null,
        selectedGap: null,
        steal: null,
        clock: null,
        ask: null,
        reveal: null,
      },
    });
    expect(view.players.map(({ timeline }) => timeline)).toEqual([
      [{ title: "Kolorowe jarmarki", artist: "Maryla Rodowicz", year: 1977 }],
      [{ title: "Baśka", artist: "Wilki", year: 1992 }],
    ]);
    expectNoSecret(view);
    expectNoSecret(playerView(playing, "p1"));
    expectNoSecret(playerView(playing, "p2"));
    // A cover set too early (it never is) would still not leak
    expectNoSecret(hostView(setCover(playing, SECRET.trackId, COVER)));
  });

  it("shows a picked gap as the pointed one, the locked gap after the lock-in, and no song data", () => {
    const picked = pickGap(playing, "p2", 0);
    expect(hostView(picked).table?.turn).toMatchObject({
      step: "guessing",
      gap: null,
      pickedGap: 0,
    });
    expectNoSecret(hostView(picked));

    const locked = withTurn(lockIn(playing, "p2", 0), { step: "stealing" });
    expect(hostView(locked).table?.turn).toMatchObject({
      step: "stealing",
      gap: 0,
      pickedGap: null,
    });
    expectNoSecret(hostView(locked));
    expectNoSecret(playerView(locked, "p1"));
  });

  it("shows a selected gap that is not confirmed yet, and drops it after the confirm and in other steps", () => {
    const selected = selectGap(playing, "p2", 1);
    expect(hostView(selected).table?.turn).toMatchObject({
      gap: null,
      pickedGap: null,
      selectedGap: 1,
    });
    expectNoSecret(hostView(selected));

    const picked = pickGap(selected, "p2", 1);
    expect(hostView(picked).table?.turn).toMatchObject({
      pickedGap: 1,
      selectedGap: null,
    });

    // "Zmień miejsce" and a tap on another gap: the TV shows the new one, as the title timeout locks it
    const moved = selectGap(picked, "p2", 0);
    expect(hostView(moved).table?.turn).toMatchObject({
      pickedGap: 1,
      selectedGap: 0,
    });

    const revealed = withTurn(lockIn(selected, "p2", 1), { step: "stealing" });
    expect(hostView(revealed).table?.turn).toMatchObject({
      gap: 1,
      selectedGap: null,
    });
  });

  it("gives only the host the id of the turn, also before the reveal, and the id does not hold the song", () => {
    const { turnId } = hostView(playing);
    expect(turnId).toBe(playing.table?.turn.id);
    expect(turnId).not.toContain(SECRET.trackId);
    expect(playerView(playing, "p1")).not.toHaveProperty("turnId");
  });

  it("gives every turn its own random id, also a repeat of the same player", () => {
    const ids = new Set(
      Array.from({ length: 20 }, () => newTurn("p1", SECRET).id),
    );
    expect(ids.size).toBe(20);
    expect([...ids][0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("gives only the host the length of the song, and not for a song the turn moved past", () => {
    expect(
      hostView(setDuration(playing, SECRET.trackId, 225_000)).songDurationMs,
    ).toBe(225_000);
    expect(
      hostView(setDuration(playing, "other", 225_000)).songDurationMs,
    ).toBeNull();
    expect(
      playerView(setDuration(playing, SECRET.trackId, 225_000), "p1"),
    ).not.toHaveProperty("songDurationMs");
  });

  it("shows the song, the cover and the outcome to everyone after the reveal", () => {
    const revealed = setCover(
      reveal(lockIn(playing, "p2", 0)),
      SECRET.trackId,
      COVER,
    );
    const shown = {
      turnId: revealed.table?.turn.id,
      card: { title: "Hidden Title", artist: "Hidden Artist", year: 1966 },
      cover: COVER,
      outcome: "right",
      answer: {
        title: "",
        artist: "",
        mode: "type",
        verdict: "pending",
        tokenGranted: false,
      },
      steals: [],
      stolenBy: null,
    };

    expect(hostView(revealed).table?.turn.reveal).toEqual(shown);
    expect(
      (playerView(revealed, "p1") as PlayerView).table?.turn.reveal,
    ).toEqual(shown);
    expect(JSON.stringify(hostView(revealed))).not.toContain(SECRET.trackId);
  });

  it("keeps the typed answer out of every view until the reveal", () => {
    const typed = {
      title: "Typed Secret Title",
      artist: "Typed Secret Artist",
    };
    const locked = lockIn(playing, "p2", 0, typed);

    [
      hostView(locked),
      playerView(locked, "p1"),
      playerView(locked, "p2"),
    ].forEach((view) => {
      expect(JSON.stringify(view)).not.toContain("Typed Secret");
      expect(JSON.stringify(view)).not.toContain("tokenGranted");
    });
  });

  it("shows the typed answer, the verdict and the token to everyone after the reveal", () => {
    const typed = { title: "hidden title", artist: "HIDDEN ARTIST" };
    const revealed = reveal(lockIn(playing, "p2", 0, typed));
    const answer = {
      title: "hidden title",
      artist: "HIDDEN ARTIST",
      mode: "type",
      verdict: "given",
      tokenGranted: true,
    };

    expect(hostView(revealed).table?.turn.reveal?.answer).toEqual(answer);
    expect(
      (playerView(revealed, "p1") as PlayerView).table?.turn.reveal?.answer,
    ).toEqual(answer);
    expect(hostView(revealed).players.map(({ tokens }) => tokens)).toEqual([
      2, 3,
    ]);
  });

  it("shows the music problem to the host only", () => {
    const failing = setProblem(playing, SECRET.trackId, "speaker-offline");

    expect(hostView(failing).problem).toBe("speaker-offline");
    expect(JSON.stringify(playerView(failing, "p1"))).not.toContain(
      "speaker-offline",
    );
  });

  it('says "last round" once a player has the target, and shows the ranking after the end', () => {
    const atTarget: GameState = {
      ...playing,
      table: { ...playing.table!, target: 1 },
    };
    const ended = endGame(atTarget);

    expect(hostView(playing).table?.lastRound).toBe(false);
    expect(hostView(atTarget).table?.lastRound).toBe(true);
    expect((playerView(atTarget, "p1") as PlayerView).table?.lastRound).toBe(
      true,
    );
    expect(hostView(ended)).toMatchObject({
      phase: "ended",
      standings: ended.result,
    });
    expect(hostView(ended).table?.lastRound).toBe(false);
    expect((playerView(ended, "p1") as PlayerView).standings).toEqual(
      ended.result,
    );
    expectNoSecret(hostView(ended));
  });

  it("never shows the undo snapshots: no hidden song, no snapshot or drawn keys", () => {
    const drawn = {
      trackId: "DrawnTrack456",
      title: "Drawn Title",
      artist: "Drawn Artist",
      year: 1955,
    };
    const game = start(STATE, {
      cards: [...STARTERS, SECRET, drawn],
      editions: ["aaae0001"],
      random: () => 0,
    });
    // Skip: the snapshot holds the hidden song and `drawn` holds the card that took its place
    const moved = recordUndo(game, "skip", "p2", skip(game, "p2"));
    expect(moved.undo).toHaveLength(1);

    [hostView(moved), playerView(moved, "p1"), playerView(moved, "p2")].forEach(
      (view) => {
        expectNoSecret(view);
        const json = JSON.stringify(view);
        expect(json).not.toContain("snapshot");
        expect(json).not.toContain("drawn");
        expect(json).not.toContain(drawn.title);
      },
    );
  });
});
