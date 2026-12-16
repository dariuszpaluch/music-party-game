import type { Server } from "http";
import type { AddressInfo } from "net";
import path from "path";

import type { HostView, PlayerView, Seat } from "../../shared/game";
import { createApp, stopApp } from "../app";
import { KvStore } from "../core";
import { createFakeMusic, type FakeMusic } from "../music/fakeMusic";
import { createGameDocument } from "./gameStore";
import { placementIsRight } from "./turn";

const HOST: Record<string, string> = {};
const WINDOW_MS = 400;

describe("undo routes (a real window of 400 ms)", () => {
  let store: KvStore;
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;
  let music: FakeMusic;

  beforeEach(async () => {
    store = new KvStore(":memory:");
    music = createFakeMusic();
    app = createApp({
      store,
      rootDir: path.join(__dirname, "../.."),
      version: "test",
      pageAssets: () => ({ js: "/x.js", css: [] }),
      music,
      decksDir: path.join(__dirname, "../decks/fixtures"),
      random: () => 0,
      stealMs: WINDOW_MS,
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    stopApp(app);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });

  const send = (
    path: string,
    body: unknown = {},
    headers: Record<string, string> = HOST,
  ) =>
    fetch(`${url}${path}`, {
      method: "POST",
      redirect: "manual",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const as = (seat: Seat) => ({ "X-Player-Token": seat.token });
  const join = async (name: string): Promise<Seat> =>
    (await (await send("/api/join", { name }, {})).json()) as Seat;
  const phoneView = async (seat: Seat): Promise<PlayerView> =>
    (await (
      await fetch(`${url}/api/player/view`, { headers: as(seat) })
    ).json()) as PlayerView;
  const errorOf = async (res: Response) => [
    res.status,
    ((await res.json()) as { error: string }).error,
  ];
  const wait = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  /** Three players, started. Returns the seats and which one is active. */
  const started = async (noPhone: string[] = []) => {
    const seats = [await join("Kasia"), await join("Ola"), await join("Tomek")];
    for (const name of noPhone) await send("/api/host/players", { name });
    const toSpotify = await fetch(`${url}/api/host/spotify/login`, {
      headers: HOST,
      redirect: "manual",
    });
    const callback = new URL(toSpotify.headers.get("location")!);
    await fetch(`${url}${callback.pathname}${callback.search}`, {
      headers: HOST,
      redirect: "manual",
    });
    await send("/api/host/music/speaker", { deviceId: "sonos-salon" });
    await send("/api/host/decks", {
      picked: ["aaae0001", "aaae0002", "aaae0004"],
    });
    await send("/api/host/game/start");
    const state = await createGameDocument(store).get();
    const active = seats.find(
      ({ playerId }) => playerId === state.table!.turn.playerId,
    )!;
    const timeline = state.players.find(
      ({ id }) => id === active.playerId,
    )!.timeline;
    const wrong = [0, 1].find(
      (gap) => !placementIsRight(timeline, gap, state.table!.turn.card.year),
    )!;
    return {
      seats,
      active,
      others: seats.filter((seat) => seat !== active),
      wrong,
    };
  };
  /**
   * The stored game without the undo stack and the deck: what the host and the phones depend on. Only the name of the
   * turn clock: an undo starts it again with its full time.
   */
  const snapshotOf = async () => {
    const { undo, table, ...rest } = await createGameDocument(store).get();
    const turn = { ...table!.turn, clock: table!.turn.clock?.name };
    return {
      rest,
      table: { ...table!, deck: undefined, turn },
      undo: undo.length,
    };
  };
  const host = async (path: string) =>
    path === "undo"
      ? send(
          "/api/host/game/undo",
          (await hostSteps()).undo ?? { move: "next", depth: 1 },
        )
      : send(`/api/host/game/${path}`);
  const hostSteps = async (): Promise<HostView> => {
    // The stream sends the current view first; read it and close
    const abort = new AbortController();
    const res = await fetch(`${url}/api/host/events`, {
      headers: HOST,
      signal: abort.signal,
    });
    const reader = res.body!.getReader();
    let text = "";
    while (!text.includes("event: view"))
      text += new TextDecoder().decode((await reader.read()).value);
    abort.abort();
    return JSON.parse(/event: view\ndata: (.*)\n\n/.exec(text)![1]) as HostView;
  };

  it("refuses with nothing-to-undo", async () => {
    await started();

    expect(await errorOf(await host("undo"))).toEqual([400, "nothing-to-undo"]);
  });

  it("lock-in, steal and the reveal by the timer: four undos go back to the start", async () => {
    const { active, others, wrong } = await started(["Babcia"]);
    const start = await snapshotOf();

    await send("/api/player/lock-in", { gap: wrong }, as(active));
    const locked = await snapshotOf();
    await send("/api/player/steal/claim", {}, as(others[0]));
    await send(
      "/api/player/steal",
      { gap: wrong === 0 ? 1 : 0 },
      as(others[0]),
    );
    await wait(WINDOW_MS + 300);
    expect((await phoneView(active)).table!.turn.step).toBe("revealed");

    // The window closed: undo re-arms the timer with a full window
    expect((await host("undo")).status).toBe(204);
    expect((await phoneView(active)).table!.turn.step).toBe("stealing");
    expect(
      ((await phoneView(active)).table!.turn.steal ?? { remainingMs: 0 })
        .remainingMs,
    ).toBeGreaterThan(WINDOW_MS - 100);
    await wait(WINDOW_MS + 300);
    expect((await phoneView(active)).table!.turn.step).toBe("revealed");

    await host("undo");
    expect((await phoneView(active)).table!.turn.step).toBe("stealing");
    await host("undo");
    expect((await snapshotOf()).table.turn).toMatchObject({
      step: "stealing",
      steals: [],
    });
    await host("undo");
    expect((await snapshotOf()).table.turn).toMatchObject({
      step: "stealing",
      thief: null,
    });
    await host("undo");
    expect(await snapshotOf()).toEqual(start);
    expect(locked.undo).toBe(1);
    expect(await errorOf(await host("undo"))).toEqual([400, "nothing-to-undo"]);
  });

  it('"Next" then undo: the host view names the move, the old song plays again at the reveal volume', async () => {
    const { active, wrong } = await started();
    await send("/api/player/lock-in", { gap: wrong }, as(active));
    await wait(WINDOW_MS + 300);
    const revealed = await snapshotOf();
    await host("next");
    expect((await hostSteps()).undo).toEqual({
      move: "next",
      player: null,
      depth: 3,
    });
    const song = (await createGameDocument(store).get()).table!.turn.card
      .trackId;
    music.calls.length = 0;

    expect((await host("undo")).status).toBe(204);

    expect(await snapshotOf()).toEqual(revealed);
    const old = (await createGameDocument(store).get()).table!.turn.card
      .trackId;
    expect(old).not.toBe(song);
    expect(music.calls).toEqual([
      { action: "setVolume", deviceId: "sonos-salon", percent: 50 },
      {
        action: "play",
        deviceId: "sonos-salon",
        trackUri: `spotify:track:${old}`,
        positionMs: 30_000,
      },
      // The reveal effect follows: volume and cover
      { action: "setVolume", deviceId: "sonos-salon", percent: 50 },
    ]);
  });

  it("undo of a lock-in or a skip plays the song again from the start at half the volume", async () => {
    const { active } = await started();
    await send("/api/player/skip", {}, as(active));
    music.calls.length = 0;

    await host("undo");

    const song = (await createGameDocument(store).get()).table!.turn.card
      .trackId;
    expect(music.calls).toEqual([
      { action: "setVolume", deviceId: "sonos-salon", percent: 25 },
      {
        action: "play",
        deviceId: "sonos-salon",
        trackUri: `spotify:track:${song}`,
        positionMs: 30_000,
      },
    ]);
  });

  it("removing a player clears the steps and the player stays removed", async () => {
    const { active, others, wrong } = await started();
    await send("/api/player/lock-in", { gap: wrong }, as(active));
    await wait(WINDOW_MS + 300);

    const gone = await fetch(`${url}/api/host/players/${others[1].playerId}`, {
      method: "DELETE",
      headers: HOST,
    });
    expect(gone.status).toBe(204);

    expect(await errorOf(await host("undo"))).toEqual([400, "nothing-to-undo"]);
    expect((await hostSteps()).players.map(({ id }) => id)).not.toContain(
      others[1].playerId,
    );
  });

  it("refuses a step the host did not confirm: the timer revealed meanwhile, and a double tap (stale-undo)", async () => {
    const { active, wrong } = await started();
    await send("/api/player/lock-in", { gap: wrong }, as(active));
    // The host reads the step of the dialog ("lock-in") ...
    const asked = (await hostSteps()).undo;
    expect(asked).toMatchObject({ move: "lock-in", depth: 1 });
    // ... and the timer reveals before the host taps "Tak"
    await wait(WINDOW_MS + 300);

    expect(await errorOf(await send("/api/host/game/undo", asked))).toEqual([
      400,
      "stale-undo",
    ]);
    expect((await phoneView(active)).table!.turn.step).toBe("revealed");

    // A fast double "Tak" with the same step undoes one move only
    const second = (await hostSteps()).undo;
    expect((await send("/api/host/game/undo", second)).status).toBe(204);
    expect(await errorOf(await send("/api/host/game/undo", second))).toEqual([
      400,
      "stale-undo",
    ]);
    expect((await hostSteps()).undo).toMatchObject({
      move: "lock-in",
      depth: 1,
    });
  });

  it("undo of the lock-in stops the steal timer: no reveal and no new step after the old deadline", async () => {
    const { active, wrong } = await started();
    await send("/api/player/lock-in", { gap: wrong }, as(active));
    await wait(WINDOW_MS - 150);

    expect((await host("undo")).status).toBe(204);
    await wait(300);

    expect((await phoneView(active)).table!.turn.step).toBe("guessing");
    expect((await hostSteps()).undo).toBeNull();
  });

  it("undo of a steal keeps the same song playing: no new play call, no volume change", async () => {
    const { active, others, wrong } = await started(["Babcia"]);
    await send("/api/player/lock-in", { gap: wrong }, as(active));
    await send("/api/player/steal/claim", {}, as(others[0]));
    await send(
      "/api/player/steal",
      { gap: wrong === 0 ? 1 : 0 },
      as(others[0]),
    );
    music.calls.length = 0;

    expect((await host("undo")).status).toBe(204);

    expect(music.calls).toEqual([]);
  });

  it("undo of the reveal in the stealing step keeps the song and only lowers the volume to half", async () => {
    const { active, wrong } = await started();
    await send("/api/player/lock-in", { gap: wrong }, as(active));
    await wait(WINDOW_MS + 300);
    music.calls.length = 0;

    expect((await host("undo")).status).toBe(204);

    expect(music.calls).toEqual([
      { action: "setVolume", deviceId: "sonos-salon", percent: 25 },
    ]);
  });
});
