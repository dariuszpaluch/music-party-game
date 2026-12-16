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

describe("steal routes (a real window of 400 ms)", () => {
  /** The fixed window of the app; undefined: the app reads the "steal window" setting. */
  let windowMs: number | undefined = WINDOW_MS;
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
      stealMs: windowMs,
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
    const others = seats.filter((seat) => seat !== active);
    const timeline = state.players.find(
      ({ id }) => id === active.playerId,
    )!.timeline;
    const gaps = [0, 1];
    const right = gaps.filter((gap) =>
      placementIsRight(timeline, gap, state.table!.turn.card.year),
    );
    const wrong = gaps.filter((gap) => !right.includes(gap));
    return { active, others, right, wrong };
  };

  it("opens the window at the lock-in, takes a steal, and gives the card to the stealer at the end", async () => {
    const { active, others, right, wrong } = await started(["Babcia"]);
    expect(wrong.length).toBeGreaterThan(0);

    await send("/api/player/lock-in", { gap: wrong[0] }, as(active));
    const open = await phoneView(others[0]);
    expect(open.table!.turn).toMatchObject({
      step: "stealing",
      steal: { picks: [], durationMs: WINDOW_MS },
    });
    expect(JSON.stringify(open)).not.toContain('"year"' + ":1990");

    expect(
      await errorOf(
        await send("/api/player/steal", { gap: right[0] }, as(others[0])),
      ),
    ).toEqual([400, "not-thief"]);
    expect(
      (await send("/api/player/steal/claim", {}, as(others[0]))).status,
    ).toBe(204);
    // One thief per window: the thief clock stops the steal clock, the others cannot press
    expect(
      await errorOf(await send("/api/player/steal/claim", {}, as(others[1]))),
    ).toEqual([400, "steal-taken"]);
    expect((await phoneView(others[1])).table!.turn).toMatchObject({
      steal: {
        frozen: true,
        thief: { playerId: others[0].playerId, picking: true },
      },
      clock: { name: "thiefPick" },
    });
    expect(
      (await send("/api/player/steal", { gap: right[0] }, as(others[0])))
        .status,
    ).toBe(204);
    expect(
      await errorOf(
        await send("/api/player/steal", { gap: wrong[0] }, as(others[0])),
      ),
    ).toEqual([400, "already-stole"]);
    expect(
      await errorOf(await send("/api/player/steal/claim", {}, as(active))),
    ).toEqual([400, "own-turn"]);

    await wait(WINDOW_MS + 300);
    const revealed = await phoneView(others[1]);
    expect(revealed.table!.turn).toMatchObject({ step: "revealed" });
    expect(revealed.table!.turn.reveal).toMatchObject({
      outcome: "wrong",
      stolenBy: others[0].playerId,
    });
    const stealer = revealed.players.find(
      ({ id }) => id === others[0].playerId,
    )!;
    expect(stealer).toMatchObject({ tokens: 1, stats: { steals: 1 } });
    expect(stealer.timeline).toHaveLength(2);
  });

  it("reveals at once when every phone passed, and a pass is final", async () => {
    const { active, others, wrong } = await started();
    await send("/api/player/lock-in", { gap: wrong[0] }, as(active));

    expect(
      (await send("/api/player/steal/pass", {}, as(others[0]))).status,
    ).toBe(204);
    expect(
      await errorOf(await send("/api/player/steal/pass", {}, as(others[0]))),
    ).toEqual([400, "already-passed"]);
    expect(
      await errorOf(await send("/api/player/steal/claim", {}, as(others[0]))),
    ).toEqual([400, "already-passed"]);
    expect(
      await errorOf(await send("/api/player/steal/pass", {}, as(active))),
    ).toEqual([400, "own-turn"]);
    const waiting = await phoneView(others[1]);
    expect(waiting.table!.turn).toMatchObject({
      step: "stealing",
      steal: { passed: [others[0].playerId] },
    });

    expect(
      (await send("/api/player/steal/pass", {}, as(others[1]))).status,
    ).toBe(204);
    // No waiting for the 400 ms window
    expect((await phoneView(others[1])).table!.turn).toMatchObject({
      step: "revealed",
    });
    expect(
      await errorOf(await send("/api/player/steal/pass", {}, as(others[1]))),
    ).toEqual([400, "not-stealing"]);
  });

  it("reveals at once when the thief picks after the others passed during the pick", async () => {
    const { active, others, right, wrong } = await started();
    await send("/api/player/lock-in", { gap: wrong[0] }, as(active));

    await send("/api/player/steal/claim", {}, as(others[0]));
    expect(
      (await send("/api/player/steal/pass", {}, as(others[1]))).status,
    ).toBe(204);
    // The thief is still picking: the window stays
    expect((await phoneView(others[1])).table!.turn.step).toBe("stealing");
    const calls = music.calls.length;
    expect(
      (await send("/api/player/steal", { gap: right[0] }, as(others[0])))
        .status,
    ).toBe(204);

    const revealed = (await phoneView(others[1])).table!.turn;
    expect(revealed).toMatchObject({ step: "revealed" });
    expect(revealed.reveal).toMatchObject({ stolenBy: others[0].playerId });
    // The early end runs the reveal effects like the normal end: the volume goes up
    expect(
      music.calls.slice(calls).some(({ action }) => action === "setVolume"),
    ).toBe(true);
  });

  it("reveals at once when the thief picks and the third phone did not pass", async () => {
    const { active, others, right, wrong } = await started();
    await send("/api/player/lock-in", { gap: wrong[0] }, as(active));
    await send("/api/player/steal/claim", {}, as(others[0]));
    expect((await phoneView(others[1])).table!.turn.step).toBe("stealing");
    const calls = music.calls.length;

    expect(
      (await send("/api/player/steal", { gap: right[0] }, as(others[0])))
        .status,
    ).toBe(204);

    expect((await phoneView(others[1])).table!.turn).toMatchObject({
      step: "revealed",
    });
    expect(
      music.calls.slice(calls).some(({ action }) => action === "setVolume"),
    ).toBe(true);
  });

  it("runs the full window after the thief pick while a seat has no phone", async () => {
    const { active, others, right, wrong } = await started(["Babcia"]);
    await send("/api/player/lock-in", { gap: wrong[0] }, as(active));
    await send("/api/player/steal/claim", {}, as(others[0]));
    await send("/api/player/steal", { gap: right[0] }, as(others[0]));

    expect((await phoneView(others[1])).table!.turn.step).toBe("stealing");
    await wait(WINDOW_MS + 300);
    expect((await phoneView(others[1])).table!.turn.step).toBe("revealed");
  });

  it("refuses a steal outside the window and a trade by the active player inside it", async () => {
    const { active, others, wrong } = await started();
    expect(
      await errorOf(await send("/api/player/steal", { gap: 0 }, as(others[0]))),
    ).toEqual([400, "not-stealing"]);

    await send("/api/player/lock-in", { gap: wrong[0] }, as(active));

    expect(
      await errorOf(await send("/api/player/skip", {}, as(active))),
    ).toEqual([400, "not-your-turn"]);
    await send("/api/player/steal/claim", {}, as(others[0]));
    expect(
      (await send("/api/player/steal", { gap: 9 }, as(others[0]))).status,
    ).toBe(400);
    await wait(WINDOW_MS + 300);
  });

  it("freezes the window on pause and ends it after the resume", async () => {
    const { active, wrong } = await started();
    await send("/api/player/lock-in", { gap: wrong[0] }, as(active));
    await send("/api/host/game/pause");

    await wait(WINDOW_MS + 300);
    const frozen = (await (
      await fetch(`${url}/api/host/view`, { headers: HOST })
    ).json()) as HostView | null;
    expect((await phoneView(active)).table!.turn.step).toBe("stealing");
    expect(frozen).not.toBeNull();

    await send("/api/host/game/resume");
    await wait(WINDOW_MS + 300);
    expect((await phoneView(active)).table!.turn.step).toBe("revealed");
  });

  describe("with the window from the settings", () => {
    beforeAll(() => {
      windowMs = undefined;
    });
    afterAll(() => {
      windowMs = WINDOW_MS;
    });

    it("opens the window with the time set before the lock-in and keeps it when the host changes it", async () => {
      const { active, others, wrong } = await started();
      await send("/api/host/game/settings", { times: { steal: 15 } });
      await send("/api/player/lock-in", { gap: wrong[0] }, as(active));
      const before = (await createGameDocument(store).get()).table!.turn;
      expect(before).toMatchObject({ step: "stealing", stealMs: 15_000 });

      expect(
        (await send("/api/host/game/settings", { times: { steal: 60 } }))
          .status,
      ).toBe(204);
      expect((await createGameDocument(store).get()).table!.turn).toMatchObject(
        {
          stealMs: 15_000,
          stealEndsAt: before.stealEndsAt,
        },
      );
      expect((await phoneView(others[0])).table!.turn.steal).toMatchObject({
        durationMs: 15_000,
      });
    });
  });
});
