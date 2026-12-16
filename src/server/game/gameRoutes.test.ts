import type { Server } from "http";
import type { AddressInfo } from "net";
import path from "path";

import type { HostView, PlayerView, Seat } from "../../shared/game";
import { createApp, stopApp } from "../app";
import { KvStore } from "../core";
import { createFakeMusic, type FakeMusic } from "../music/fakeMusic";
import { createGameDocument } from "./gameStore";

const HOST: Record<string, string> = {};
const COVER = "https://i.scdn.co/image/test-cover";

describe("game routes (start, lock-in, next)", () => {
  let store: KvStore;
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;
  let music: FakeMusic;
  /** Moves the clock of the app ahead (ms), e.g. past a deadline, without a real wait. */
  let skewMs = 0;

  beforeEach(async () => {
    store = new KvStore(":memory:");
    skewMs = 0;
    music = createFakeMusic();
    app = createApp({
      store,
      rootDir: path.join(__dirname, "../.."),
      version: "test",
      pageAssets: () => ({ js: "/x.js", css: [] }),
      music,
      decksDir: path.join(__dirname, "../decks/fixtures"),
      // Always the first choice: the deck order and the turn order are fixed
      random: () => 0,
      // No steal window here: the lock-in reveals at once (the window has its own tests)
      stealMs: 0,
      covers: async () => COVER,
      now: () => new Date(Date.now() + skewMs),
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
  /** The turn id the host screen sends: the revealed card's, or a made-up one before the reveal. */
  const songId = async (): Promise<string> =>
    (await hostView()).turnId ?? "none";
  const turnId = async (): Promise<string> =>
    (await hostView()).table!.turn.reveal?.turnId ?? "none";
  const join = async (name: string): Promise<Seat> =>
    (await (await send("/api/join", { name }, {})).json()) as Seat;
  const hostView = async (): Promise<HostView> => {
    const abort = new AbortController();
    const res = await fetch(`${url}/api/host/events`, {
      headers: HOST,
      signal: abort.signal,
    });
    const reader = res.body!.getReader();
    let text = "";
    while (!text.includes("event: view"))
      text += new TextDecoder().decode((await reader.read()).value);
    const match = /event: view\ndata: (.*)\n\n/.exec(text)!;
    abort.abort();
    return JSON.parse(match[1]) as HostView;
  };
  const phoneView = async (seat: Seat): Promise<PlayerView> =>
    (await (
      await fetch(`${url}/api/player/view`, {
        headers: { "X-Player-Token": seat.token },
      })
    ).json()) as PlayerView;
  const login = async (): Promise<void> => {
    const toSpotify = await fetch(`${url}/api/host/spotify/login`, {
      headers: HOST,
      redirect: "manual",
    });
    const callback = new URL(toSpotify.headers.get("location")!);
    await fetch(`${url}${callback.pathname}${callback.search}`, {
      headers: HOST,
      redirect: "manual",
    });
  };
  const errorOf = async (res: Response) => [
    res.status,
    ((await res.json()) as { error: string }).error,
  ];
  /** The stored turn card: what no browser may see before the reveal. */
  const secretCard = async () =>
    (await createGameDocument(store).get()).table!.turn.card;
  /** Two players, Spotify on, Sonos Salon picked, editions 0001 + 0002 (4 cards). */
  const ready = async () => {
    const kasia = await join("Kasia");
    const ola = await join("Ola");
    await login();
    await send("/api/host/music/speaker", { deviceId: "sonos-salon" });
    await send("/api/host/decks", { picked: ["aaae0001", "aaae0002"] });
    return { kasia, ola };
  };

  it("refuses the start with a clear code: no players, Spotify off, no speaker, too few cards", async () => {
    expect(await errorOf(await send("/api/host/game/start"))).toEqual([
      400,
      "no-players",
    ]);
    await join("Kasia");
    expect(await errorOf(await send("/api/host/game/start"))).toEqual([
      400,
      "not-connected",
    ]);
    await login();
    expect(await errorOf(await send("/api/host/game/start"))).toEqual([
      400,
      "no-speaker",
    ]);
    await send("/api/host/music/speaker", { deviceId: "sonos-salon" });
    await join("Ola");
    await join("Tomek");
    // Edition aaae0001 alone has 3 cards: 3 starting cards and nothing to guess
    expect(await errorOf(await send("/api/host/game/start"))).toEqual([
      400,
      "deck-empty",
    ]);
    expect((await hostView()).phase).toBe("lobby");
  });

  it("plays one full turn: start, song at half volume, lock-in, reveal at full volume with the cover, next", async () => {
    const { kasia, ola } = await ready();

    expect((await send("/api/host/game/start")).status).toBe(204);

    const started = await hostView();
    expect(started.phase).toBe("playing");
    expect(started.table).toMatchObject({
      round: 1,
      order: [ola.playerId, kasia.playerId],
      editions: ["Original", "Original 2nd edition"],
    });
    expect(started.table!.turn).toEqual({
      playerId: ola.playerId,
      step: "guessing",
      gap: null,
      pickedGap: null,
      selectedGap: null,
      steal: null,
      clock: {
        name: "gapPick",
        remainingMs: expect.any(Number),
        frozen: false,
        durationMs: 60_000,
      },
      ask: null,
      reveal: null,
    });
    expect(started.players.map(({ timeline }) => timeline.length)).toEqual([
      1, 1,
    ]);
    const secret = await secretCard();
    expect(music.calls).toEqual([
      { action: "setVolume", deviceId: "sonos-salon", percent: 25 },
      {
        action: "play",
        deviceId: "sonos-salon",
        trackUri: `spotify:track:${secret.trackId}`,
        positionMs: 30_000,
      },
    ]);
    // Nothing of the song in any answer before the reveal
    for (const view of [
      started,
      await phoneView(kasia),
      await phoneView(ola),
    ]) {
      const json = JSON.stringify(view);
      [
        secret.trackId,
        secret.title,
        secret.artist,
        `"year":${secret.year}`,
      ].forEach((part) => expect(json).not.toContain(part));
    }

    expect(
      await errorOf(
        await send(
          "/api/player/lock-in",
          { gap: 0 },
          { "X-Player-Token": kasia.token },
        ),
      ),
    ).toEqual([400, "not-your-turn"]);
    expect(await errorOf(await send("/api/host/game/next"))).toEqual([
      400,
      "not-revealed",
    ]);
    expect(
      (
        await send(
          "/api/player/lock-in",
          { gap: 0 },
          { "X-Player-Token": ola.token },
        )
      ).status,
    ).toBe(204);

    const revealed = await phoneView(kasia);
    expect(revealed.table!.turn).toMatchObject({ step: "revealed", gap: 0 });
    expect(revealed.table!.turn.reveal).toEqual({
      turnId: expect.any(String),
      card: { title: secret.title, artist: secret.artist, year: secret.year },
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
    });
    expect(
      revealed.players.find(({ id }) => id === ola.playerId)!.timeline,
    ).toHaveLength(2);
    expect(music.calls.slice(2)).toEqual([
      { action: "setVolume", deviceId: "sonos-salon", percent: 50 },
    ]);

    expect((await send("/api/host/game/next")).status).toBe(204);
    const second = await hostView();
    expect(second.table!.turn).toEqual({
      playerId: kasia.playerId,
      step: "guessing",
      gap: null,
      pickedGap: null,
      selectedGap: null,
      steal: null,
      clock: {
        name: "gapPick",
        remainingMs: expect.any(Number),
        frozen: false,
        durationMs: 60_000,
      },
      ask: null,
      reveal: null,
    });
    expect(music.calls.at(-1)).toMatchObject({ action: "play" });
  });

  it("plays the reveal again, not the song, on retry after the reveal", async () => {
    const { ola } = await ready();
    await send("/api/host/game/start");
    await send(
      "/api/player/lock-in",
      { gap: 0 },
      { "X-Player-Token": ola.token },
    );
    const before = music.calls.length;

    expect((await send("/api/host/game/retry")).status).toBe(204);

    expect(music.calls.slice(before)).toEqual([
      { action: "setVolume", deviceId: "sonos-salon", percent: 50 },
    ]);
    expect((await phoneView(ola)).table!.turn.reveal!.cover).toBe(COVER);
  });

  it("refuses a bad gap and a phone without a seat", async () => {
    const { ola } = await ready();
    await send("/api/host/game/start");

    expect(
      await errorOf(
        await send(
          "/api/player/lock-in",
          { gap: 5 },
          { "X-Player-Token": ola.token },
        ),
      ),
    ).toEqual([400, "bad-gap"]);
    expect(
      (
        await send(
          "/api/player/lock-in",
          { gap: "x" },
          { "X-Player-Token": ola.token },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await send(
          "/api/player/lock-in",
          { gap: 0 },
          { "X-Player-Token": "nope" },
        )
      ).status,
    ).toBe(404);
  });

  it("starts the game even when the speaker fails, shows the problem and plays on retry", async () => {
    await ready();
    await send("/api/host/music/speaker", { deviceId: "sonos-lazienka" });

    expect((await send("/api/host/game/start")).status).toBe(204);
    expect((await hostView()).problem).toBe("speaker-offline");
    expect(music.calls).toEqual([]);

    await send("/api/host/music/speaker", { deviceId: "sonos-kuchnia" });
    expect((await send("/api/host/game/retry")).status).toBe(204);
    expect((await hostView()).problem).toBeNull();
    expect(music.calls.at(-1)).toMatchObject({
      action: "play",
      deviceId: "sonos-kuchnia",
    });
  });

  describe("the typed answer and the tokens", () => {
    const tokensOf = (view: HostView, id: string) =>
      view.players.find((p) => p.id === id)!.tokens;

    it("gives a token at once for a loose match, with no verdict for the host to give", async () => {
      const { ola } = await ready();
      await send("/api/host/game/start");
      const secret = await secretCard();
      // Wrong gap on purpose: the token comes anyway
      const lockedIn = await send(
        "/api/player/lock-in",
        {
          gap: 1,
          title: ` ${secret.title.toUpperCase()} `,
          artist: secret.artist.toLowerCase(),
        },
        { "X-Player-Token": ola.token },
      );
      expect(lockedIn.status).toBe(204);

      const revealed = await hostView();
      expect(revealed.table!.turn.reveal!.answer).toEqual({
        title: secret.title.toUpperCase(),
        artist: secret.artist.toLowerCase(),
        mode: "type",
        verdict: "given",
        tokenGranted: true,
      });
      expect(tokensOf(revealed, ola.playerId)).toBe(3);
      expect(
        await errorOf(
          await send("/api/host/game/answer", {
            accepted: false,
            turnId: await turnId(),
          }),
        ),
      ).toEqual([400, "verdict-decided"]);
      expect(tokensOf(await hostView(), ola.playerId)).toBe(3);
    });

    it('waits for the host after a spoken, a wrong and an empty answer, then "+1 żeton" or "Nie" decides', async () => {
      const { ola } = await ready();
      await send("/api/host/game/start");
      const open = {
        title: "",
        artist: "",
        mode: "voice",
        verdict: "pending",
        tokenGranted: false,
      };

      await send(
        "/api/player/lock-in",
        { gap: 1, title: "ignored", mode: "voice" },
        { "X-Player-Token": ola.token },
      );
      expect((await hostView()).table!.turn.reveal!.answer).toEqual(open);
      expect(tokensOf(await hostView(), ola.playerId)).toBe(2);

      expect(
        (
          await send("/api/host/game/answer", {
            accepted: true,
            turnId: await turnId(),
          })
        ).status,
      ).toBe(204);
      expect((await hostView()).table!.turn.reveal!.answer).toMatchObject({
        verdict: "given",
        tokenGranted: true,
      });
      expect(tokensOf(await hostView(), ola.playerId)).toBe(3);

      // "Cofnij ruch" covers the verdict: the token goes and the verdict is open again
      const { undo } = await hostView();
      expect(undo).toMatchObject({ move: "answer" });
      expect(
        (
          await send("/api/host/game/undo", {
            move: "answer",
            depth: undo!.depth,
          })
        ).status,
      ).toBe(204);
      expect((await hostView()).table!.turn.reveal!.answer).toEqual(open);
      expect(tokensOf(await hostView(), ola.playerId)).toBe(2);

      expect(
        (
          await send("/api/host/game/answer", {
            accepted: false,
            turnId: await turnId(),
          })
        ).status,
      ).toBe(204);
      expect((await hostView()).table!.turn.reveal!.answer).toMatchObject({
        verdict: "none",
        tokenGranted: false,
      });
      expect(tokensOf(await hostView(), ola.playerId)).toBe(2);
    });

    it('auto-advance: no countdown while the verdict is open, one after it; "stop" removes it for this reveal', async () => {
      const { ola } = await ready();
      await send("/api/host/game/start");
      await send(
        "/api/player/lock-in",
        { gap: 1, title: "", mode: "voice" },
        { "X-Player-Token": ola.token },
      );
      expect((await hostView()).table!.turn.clock).toBeNull();

      await send("/api/host/game/answer", {
        accepted: false,
        turnId: await turnId(),
      });
      expect((await hostView()).table!.turn.clock).toMatchObject({
        name: "autoNext",
        frozen: false,
        durationMs: 20_000,
      });

      // A stale id is a no-op success: the countdown stays
      expect(
        (await send("/api/host/game/stop-auto-next", { turnId: "old-turn" }))
          .status,
      ).toBe(204);
      expect((await hostView()).table!.turn.clock).toMatchObject({
        name: "autoNext",
      });
      expect(
        (
          await send("/api/host/game/stop-auto-next", {
            turnId: await turnId(),
          })
        ).status,
      ).toBe(204);
      expect((await hostView()).table!.turn.clock).toBeNull();
      expect((await send("/api/host/game/next")).status).toBe(204);
      expect((await hostView()).table!.turn.clock).toMatchObject({
        name: "gapPick",
      });
    });

    it('"next" with the id of a turn that is over is a no-op success: a lost race does not skip a player', async () => {
      const { ola } = await ready();
      await send("/api/host/game/start");
      await send(
        "/api/player/lock-in",
        { gap: 1, title: "", mode: "voice" },
        { "X-Player-Token": ola.token },
      );
      const revealedId = await turnId();

      expect(
        (await send("/api/host/game/next", { turnId: revealedId })).status,
      ).toBe(204);
      const after = await hostView();
      expect(after.table!.turn.step).toBe("guessing");
      const calls = music.calls.length;

      expect(
        (await send("/api/host/game/next", { turnId: revealedId })).status,
      ).toBe(204);
      const same = (await hostView()).table!;
      expect([same.turn.playerId, same.turn.step, same.round]).toEqual([
        after.table!.turn.playerId,
        "guessing",
        after.table!.round,
      ]);
      expect(music.calls).toHaveLength(calls);
    });

    it("refuses a verdict that names another turn", async () => {
      const { ola } = await ready();
      await send("/api/host/game/start");
      await send(
        "/api/player/lock-in",
        { gap: 0, title: "x" },
        { "X-Player-Token": ola.token },
      );

      expect(
        await errorOf(
          await send("/api/host/game/answer", {
            accepted: true,
            turnId: "old-turn",
          }),
        ),
      ).toEqual([400, "stale-turn"]);
      expect(
        (await send("/api/host/game/answer", { accepted: true })).status,
      ).toBe(400);
    });

    it("keeps the typed answer out of the views before the reveal", async () => {
      const { kasia, ola } = await ready();
      await send("/api/host/game/start");
      // A refused lock-in (bad gap) must not store or echo the answer
      await send(
        "/api/player/lock-in",
        { gap: 9, title: "Typed Secret", artist: "Typed Artist" },
        { "X-Player-Token": ola.token },
      );

      for (const view of [
        await hostView(),
        await phoneView(kasia),
        await phoneView(ola),
      ]) {
        expect(JSON.stringify(view)).not.toContain("Typed");
      }
    });

    it("refuses a verdict before the reveal", async () => {
      await ready();
      await send("/api/host/game/start");
      expect(
        await errorOf(
          await send("/api/host/game/answer", {
            accepted: true,
            turnId: await turnId(),
          }),
        ),
      ).toEqual([400, "not-revealed"]);
      expect(
        (
          await send("/api/host/game/answer", {
            accepted: "yes",
            turnId: await turnId(),
          })
        ).status,
      ).toBe(400);
    });

    it("refuses a typed answer that is too long", async () => {
      const { ola } = await ready();
      await send("/api/host/game/start");

      const res = await send(
        "/api/player/lock-in",
        { gap: 0, title: "x".repeat(81) },
        { "X-Player-Token": ola.token },
      );

      expect(res.status).toBe(400);
      expect((await hostView()).table!.turn.step).toBe("guessing");
    });
  });
  describe("host turn controls", () => {
    const SALON = { deviceId: "sonos-salon" };
    const removePlayer = (id: string) =>
      fetch(`${url}/api/host/players/${id}`, {
        method: "DELETE",
        headers: HOST,
      });
    const lockInAs = (seat: Seat, body: object = { gap: 0 }) =>
      send("/api/player/lock-in", body, { "X-Player-Token": seat.token });

    it('pauses the music and refuses a phone lock-in and "Next" until the host resumes', async () => {
      const { ola } = await ready();
      await send("/api/host/game/start");

      expect((await send("/api/host/game/pause")).status).toBe(204);

      expect(music.calls.at(-1)).toEqual({ action: "pause", ...SALON });
      expect((await hostView()).table!.paused).toBe(true);
      expect(await errorOf(await lockInAs(ola))).toEqual([400, "paused"]);
      expect(await errorOf(await send("/api/host/game/next"))).toEqual([
        400,
        "paused",
      ]);
      expect((await hostView()).table!.turn.gap).toBeNull();

      expect((await send("/api/host/game/resume")).status).toBe(204);

      expect(music.calls.at(-1)).toEqual({ action: "resume", ...SALON });
      expect((await lockInAs(ola)).status).toBe(204);
    });

    it("shows a pause that the speaker refuses as a music problem, not as an error answer", async () => {
      await ready();
      await send("/api/host/game/start");
      await send("/api/host/music/speaker", { deviceId: "sonos-lazienka" });

      expect((await send("/api/host/game/pause")).status).toBe(204);

      const view = await hostView();
      expect(view.table!.paused).toBe(true);
      expect(view.problem).toBe("speaker-offline");
    });

    it("refuses a lock-in and a pick after the gap-pick deadline, when the timer is late", async () => {
      const { ola } = await ready();
      await send("/api/host/game/start");
      skewMs = 61_000;

      expect(
        await errorOf(
          await send(
            "/api/player/pick",
            { gap: 0 },
            { "X-Player-Token": ola.token },
          ),
        ),
      ).toEqual([400, "time-over"]);
      expect(
        await errorOf(
          await send(
            "/api/player/lock-in",
            { gap: 0 },
            { "X-Player-Token": ola.token },
          ),
        ),
      ).toEqual([400, "time-over"]);
      expect((await hostView()).table!.turn).toMatchObject({
        step: "guessing",
        gap: null,
      });
    });

    it('runs the gap-pick clock: frozen while paused, full again after an undo; "Zakończ turę" is gone', async () => {
      const { ola } = await ready();
      await send("/api/host/game/start");
      const clock = async () => (await hostView()).table!.turn.clock!;

      expect((await clock()).remainingMs).toBeGreaterThan(55_000);
      await send("/api/host/game/pause");
      const frozen = await clock();
      expect(frozen.frozen).toBe(true);
      expect((await clock()).remainingMs).toBe(frozen.remainingMs);
      await send("/api/host/game/resume");

      await lockInAs(ola);
      expect((await hostView()).table!.turn.clock).toBeNull();
      expect(
        (await send("/api/host/game/undo", { move: "lock-in", depth: 1 }))
          .status,
      ).toBe(204);
      expect(await clock()).toMatchObject({
        frozen: false,
        durationMs: 60_000,
      });
      expect((await clock()).remainingMs).toBeGreaterThan(55_000);

      expect((await send("/api/host/game/end-turn")).status).toBe(404);
    });

    it("adds a player without a phone in the lobby and during the game, under the phone name rules", async () => {
      await join("Kasia");
      expect((await send("/api/host/players", { name: "Babcia" })).status).toBe(
        204,
      );
      expect(
        await errorOf(await send("/api/host/players", { name: "BABCIA" })),
      ).toEqual([400, "name-taken"]);

      const view = await hostView();
      expect(view.players.map(({ name, phone }) => [name, phone])).toEqual([
        ["Kasia", true],
        ["Babcia", false],
      ]);
    });

    it("lets a phone join during the game: card and 2 tokens now, a place in the order next round", async () => {
      const { kasia, ola } = await ready();
      await send("/api/host/game/start");

      const late = await join("Tomek");

      const view = await phoneView(late);
      expect(view.me).toMatchObject({ name: "Tomek", tokens: 2 });
      expect(view.me.timeline).toHaveLength(1);
      expect(view.table).toMatchObject({
        order: [ola.playerId, kasia.playerId],
        pending: [late.playerId],
      });
      expect(await errorOf(await lockInAs(late))).toEqual([
        400,
        "not-your-turn",
      ]);
      expect((await hostView()).players).toHaveLength(3);
    });

    it("refuses a late join when the deck has no card left", async () => {
      await ready();
      await send("/api/host/game/start");
      await join("Tomek");

      expect(
        await errorOf(await send("/api/join", { name: "Zofia" }, {})),
      ).toEqual([400, "no-cards"]);
    });

    it("tells the phone of a removed player and keeps the others going", async () => {
      const { kasia, ola } = await ready();
      await send("/api/host/game/start");

      expect((await removePlayer(kasia.playerId)).status).toBe(204);

      const view = await hostView();
      expect(view.players.map(({ id }) => id)).toEqual([ola.playerId]);
      expect(view.table!.order).toEqual([ola.playerId]);
      expect(await phoneView(kasia)).toEqual({ removed: true });
      expect(await errorOf(await lockInAs(kasia))).toEqual([404, "no-seat"]);
      expect((await removePlayer("nope")).status).toBe(400);
    });

    it("starts a new song at once when the active player is removed", async () => {
      const { kasia, ola } = await ready();
      await send("/api/host/game/start");
      const before = await secretCard();
      const playsBefore = music.calls.filter(
        ({ action }) => action === "play",
      ).length;

      expect((await removePlayer(ola.playerId)).status).toBe(204);

      const view = await hostView();
      expect(view.table!.turn).toMatchObject({
        playerId: kasia.playerId,
        step: "guessing",
      });
      expect((await secretCard()).trackId).not.toBe(before.trackId);
      expect(
        music.calls.filter(({ action }) => action === "play"),
      ).toHaveLength(playsBefore + 1);
    });

    it("pauses the speaker when the last player is removed", async () => {
      const { kasia, ola } = await ready();
      await send("/api/host/game/start");
      await removePlayer(kasia.playerId);

      await removePlayer(ola.playerId);

      expect(music.calls.at(-1)).toEqual({ action: "pause", ...SALON });
    });

    it("refuses a retry during a pause and keeps the speaker silent", async () => {
      await ready();
      await send("/api/host/game/start");
      await send("/api/host/game/pause");
      const calls = music.calls.length;

      expect(await errorOf(await send("/api/host/game/retry"))).toEqual([
        400,
        "paused",
      ]);

      expect(music.calls).toHaveLength(calls);
    });

    it('plays the song again from the start on "Zagraj od nowa", also with no problem shown', async () => {
      await ready();
      await send("/api/host/game/start");
      const calls = music.calls.length;

      expect((await send("/api/host/game/replay")).status).toBe(204);

      const trackUri = `spotify:track:${(await secretCard()).trackId}`;
      expect(music.calls.slice(calls)).toEqual([
        { action: "setVolume", ...SALON, percent: 25 },
        { action: "play", ...SALON, trackUri, positionMs: 30_000 },
      ]);
    });

    it("shows the gap the active phone points at on the TV, and refuses it from another phone", async () => {
      const { kasia, ola } = await ready();
      await send("/api/host/game/start");
      const active =
        (await hostView()).table!.turn.playerId === kasia.playerId
          ? kasia
          : ola;
      const other = active === kasia ? ola : kasia;
      const pick = (seat: Seat, gap: number) =>
        send("/api/player/pick", { gap }, { "X-Player-Token": seat.token });

      expect((await pick(active, 1)).status).toBe(204);
      // The tap starts the ask step: the TV shows the card at the gap and the ask clock runs
      expect((await hostView()).table!.turn).toMatchObject({
        gap: null,
        pickedGap: 1,
        ask: "open",
        clock: { name: "ask" },
      });
      expect((await pick(active, 0)).status).toBe(204);
      expect((await hostView()).table!.turn).toMatchObject({
        pickedGap: 0,
        clock: { name: "ask" },
      });
      expect(await errorOf(await pick(other, 0))).toEqual([
        400,
        "not-your-turn",
      ]);
      expect(await errorOf(await pick(active, 5))).toEqual([400, "bad-gap"]);

      await lockInAs(active, { gap: 0 });
      expect((await hostView()).table!.turn.pickedGap).toBeNull();
    });

    it("keeps a selected gap off the TV: only the own phone gets it, and it starts no title step", async () => {
      const { kasia, ola } = await ready();
      await send("/api/host/game/start");
      const active =
        (await hostView()).table!.turn.playerId === kasia.playerId
          ? kasia
          : ola;
      const other = active === kasia ? ola : kasia;
      const select = (seat: Seat, gap: number) =>
        send("/api/player/select", { gap }, { "X-Player-Token": seat.token });

      expect((await select(active, 1)).status).toBe(204);
      expect((await hostView()).table!.turn).toMatchObject({
        gap: null,
        pickedGap: null,
        clock: { name: "gapPick" },
      });
      expect((await phoneView(active)).selectedGap).toBe(1);
      expect((await phoneView(other)).selectedGap).toBeNull();
      expect(await errorOf(await select(other, 0))).toEqual([
        400,
        "not-your-turn",
      ]);
      expect(await errorOf(await select(active, 5))).toEqual([400, "bad-gap"]);

      await send(
        "/api/player/pick",
        { gap: 1 },
        { "X-Player-Token": active.token },
      );
      expect((await hostView()).table!.turn).toMatchObject({
        pickedGap: 1,
        clock: { name: "ask" },
      });
    });

    it('answers "Znasz tytuł i wykonawcę?": TAK starts the title step, NIE reveals with no answer, both undoable', async () => {
      const { kasia, ola } = await ready();
      await send("/api/host/game/start");
      const active =
        (await hostView()).table!.turn.playerId === kasia.playerId
          ? kasia
          : ola;
      const other = active === kasia ? ola : kasia;
      const ask = (seat: Seat, knows: unknown) =>
        send("/api/player/ask", { knows }, { "X-Player-Token": seat.token });

      expect(await errorOf(await ask(active, true))).toEqual([
        400,
        "not-your-turn",
      ]);
      await send(
        "/api/player/pick",
        { gap: 1 },
        { "X-Player-Token": active.token },
      );
      expect(await errorOf(await ask(other, true))).toEqual([
        400,
        "not-your-turn",
      ]);
      expect((await ask(active, "tak")).status).toBe(400);

      expect((await ask(active, true)).status).toBe(204);
      expect((await hostView()).table!.turn).toMatchObject({
        ask: "yes",
        clock: { name: "title" },
      });
      expect((await hostView()).undo).toMatchObject({ move: "ask-yes" });
      await send("/api/host/game/undo", { move: "ask-yes", depth: 1 });
      expect((await hostView()).table!.turn).toMatchObject({
        ask: "open",
        clock: { name: "ask" },
      });

      const before = music.calls.length;
      expect((await ask(active, false)).status).toBe(204);
      // No steal window in these tests: the reveal comes at once, with its music
      expect((await hostView()).table!.turn).toMatchObject({
        step: "revealed",
        ask: "no",
        reveal: { answer: { title: "", verdict: "none" } },
      });
      expect(music.calls.slice(before)).toContainEqual({
        action: "setVolume",
        ...SALON,
        percent: 50,
      });
      expect((await hostView()).undo).toMatchObject({ move: "ask-no" });
    });

    it('refuses "Zagraj od nowa" during a pause', async () => {
      await ready();
      await send("/api/host/game/start");
      await send("/api/host/game/pause");

      expect(await errorOf(await send("/api/host/game/replay"))).toEqual([
        400,
        "paused",
      ]);
    });

    it("sets only the guess volume on the speaker while the players guess, and the volume after the reveal", async () => {
      const { kasia, ola } = await ready();
      await send("/api/host/game/start");
      const calls = music.calls.length;

      await send("/api/host/music/volume", { percent: 80 });
      expect(music.calls).toHaveLength(calls);
      await send("/api/host/music/guess-volume", { percent: 30 });
      expect(music.calls.at(-1)).toEqual({
        action: "setVolume",
        ...SALON,
        percent: 30,
      });

      await lockInAs(
        (await hostView()).table!.turn.playerId === kasia.playerId
          ? kasia
          : ola,
      );
      expect(music.calls.at(-1)).toEqual({
        action: "setVolume",
        ...SALON,
        percent: 80,
      });
      const revealed = music.calls.length;
      await send("/api/host/music/guess-volume", { percent: 10 });
      expect(music.calls).toHaveLength(revealed);
    });

    it("ends a running game: the music stops and the lobby comes back with the same players", async () => {
      await ready();
      await send("/api/host/game/start");

      expect((await send("/api/host/game/restart")).status).toBe(204);

      expect(music.calls.at(-1)).toEqual({ action: "pause", ...SALON });
      const lobby = await hostView();
      expect(lobby).toMatchObject({ phase: "lobby", table: null });
      expect(lobby.players.map(({ name }) => name)).toEqual(["Kasia", "Ola"]);
    });

    it("lets a removed phone join again as a new seat", async () => {
      const { kasia } = await ready();
      await send("/api/host/game/start");
      await removePlayer(kasia.playerId);

      const again = await join("Kasia");

      expect(again.playerId).not.toBe(kasia.playerId);
      expect((await phoneView(again)).me.name).toBe("Kasia");
    });
  });
  describe("skip and trade", () => {
    const as = (seat: Seat) => ({ "X-Player-Token": seat.token });
    const tokensOf = (view: HostView, id: string) =>
      view.players.find((p) => p.id === id)!.tokens;
    /** A bigger deck (13 cards), so skips and trades do not use it up. */
    const bigDeck = () =>
      send("/api/host/decks", { picked: ["aaae0001", "aaae0002", "aaae0004"] });
    /** The active phone locks in with the right title and artist: a token at the reveal (3 tokens). */
    const earnToken = async (seat: Seat) => {
      const { title, artist } = await secretCard();
      await send("/api/player/lock-in", { gap: 0, title, artist }, as(seat));
    };

    it("skips my song for 1 token: a new song plays from the start at half volume, and nothing leaks", async () => {
      const { kasia, ola } = await ready();
      await bigDeck();
      await send("/api/host/game/start");
      const first = await secretCard();
      music.calls.length = 0;

      expect((await send("/api/player/skip", {}, as(ola))).status).toBe(204);

      const view = await hostView();
      expect(tokensOf(view, ola.playerId)).toBe(1);
      expect(view.table!.turn).toEqual({
        playerId: ola.playerId,
        step: "guessing",
        gap: null,
        pickedGap: null,
        selectedGap: null,
        steal: null,
        clock: {
          name: "gapPick",
          remainingMs: expect.any(Number),
          frozen: false,
          durationMs: 60_000,
        },
        ask: null,
        reveal: null,
      });
      const second = await secretCard();
      expect(second.trackId).not.toBe(first.trackId);
      // The fixture deck may hand out its unplayable track first: that one is swapped for free, so look at the last two
      expect(music.calls.slice(-2)).toEqual([
        { action: "setVolume", deviceId: "sonos-salon", percent: 25 },
        {
          action: "play",
          deviceId: "sonos-salon",
          trackUri: `spotify:track:${second.trackId}`,
          positionMs: 30_000,
        },
      ]);
      const seen = [view, await phoneView(kasia), await phoneView(ola)].map(
        (each) => JSON.stringify(each),
      );
      seen.forEach((json) =>
        [second.trackId, second.title, second.artist].forEach((part) =>
          expect(json).not.toContain(part),
        ),
      );
    });

    it("refuses a skip from a phone that is not on turn, with no tokens, after the reveal, or while paused", async () => {
      const { kasia, ola } = await ready();
      await bigDeck();
      await send("/api/host/game/start");
      expect(
        await errorOf(await send("/api/player/skip", {}, as(kasia))),
      ).toEqual([400, "not-your-turn"]);
      await send("/api/host/game/pause");
      expect(
        await errorOf(await send("/api/player/skip", {}, as(ola))),
      ).toEqual([400, "paused"]);
      await send("/api/host/game/resume");
      await send("/api/player/skip", {}, as(ola));
      await send("/api/player/skip", {}, as(ola));
      expect(
        await errorOf(await send("/api/player/skip", {}, as(ola))),
      ).toEqual([400, "no-tokens"]);
      expect(
        (await send("/api/player/skip", {}, { "X-Player-Token": "nope" }))
          .status,
      ).toBe(404);
      expect(tokensOf(await hostView(), ola.playerId)).toBe(0);
    });

    describe("repeating the turn and seeking", () => {
      it('"Powtórz turę" gives the player a new song, free, and leaves the old one enabled', async () => {
        const { ola } = await ready();
        await bigDeck();
        await send("/api/host/game/start");
        const first = await secretCard();
        music.calls.length = 0;

        expect(
          (await send("/api/host/game/repeat-turn", { turnId: await songId() }))
            .status,
        ).toBe(204);

        const second = await secretCard();
        expect(second.trackId).not.toBe(first.trackId);
        expect(tokensOf(await hostView(), ola.playerId)).toBe(2);
        expect(music.calls.at(-1)).toEqual({
          action: "play",
          deviceId: "sonos-salon",
          trackUri: `spotify:track:${second.trackId}`,
          positionMs: 30_000,
        });
        expect(
          (await store.get<string[]>("disabledSongs"))?.value ?? [],
        ).toEqual([]);
      });

      it('undo of "Powtórz turę" brings the old song back and plays it', async () => {
        await ready();
        await bigDeck();
        await send("/api/host/game/start");
        const first = await secretCard();
        await send("/api/host/game/repeat-turn", { turnId: await songId() });

        expect(
          (await send("/api/host/game/undo", { move: "repeat", depth: 1 }))
            .status,
        ).toBe(204);

        expect((await secretCard()).trackId).toBe(first.trackId);
        expect(music.calls.at(-1)).toMatchObject({
          action: "play",
          trackUri: `spotify:track:${first.trackId}`,
        });
      });

      it('refuses a second "Powtórz turę" click with the old song id (stale-turn)', async () => {
        await ready();
        await bigDeck();
        await send("/api/host/game/start");
        const old = await songId();
        await send("/api/host/game/repeat-turn", { turnId: old });
        const second = await secretCard();

        expect(
          await errorOf(
            await send("/api/host/game/repeat-turn", { turnId: old }),
          ),
        ).toEqual([400, "stale-turn"]);
        expect((await secretCard()).trackId).toBe(second.trackId);
      });

      it('"+15 s" seeks the song of the turn on the speaker', async () => {
        await ready();
        await send("/api/host/game/start");

        expect((await send("/api/host/game/seek")).status).toBe(204);

        expect(music.calls.at(-1)).toEqual({
          action: "seek",
          deviceId: "sonos-salon",
          deltaMs: 15_000,
        });
      });

      it("both are refused while paused", async () => {
        await ready();
        await bigDeck();
        await send("/api/host/game/start");
        await send("/api/host/game/pause");
        const calls = music.calls.length;

        expect(
          await errorOf(
            await send("/api/host/game/repeat-turn", {
              turnId: await songId(),
            }),
          ),
        ).toEqual([400, "paused"]);
        expect(await errorOf(await send("/api/host/game/seek"))).toEqual([
          400,
          "paused",
        ]);
        expect(music.calls).toHaveLength(calls);
      });
    });

    describe("disabling a song", () => {
      const disabledList = async () =>
        (await store.get<string[]>("disabledSongs"))?.value ?? [];

      it("the host skip disables the song for good, costs nothing and plays the next card", async () => {
        const { ola } = await ready();
        await bigDeck();
        await send("/api/host/game/start");
        const first = await secretCard();
        music.calls.length = 0;

        expect(
          (
            await send("/api/host/game/disable-song", {
              turnId: await songId(),
            })
          ).status,
        ).toBe(204);

        expect(await disabledList()).toEqual([first.trackId]);
        expect(tokensOf(await hostView(), ola.playerId)).toBe(2);
        const second = await secretCard();
        expect(second.trackId).not.toBe(first.trackId);
        expect(music.calls.at(-1)).toEqual({
          action: "play",
          deviceId: "sonos-salon",
          trackUri: `spotify:track:${second.trackId}`,
          positionMs: 30_000,
        });
        // Every deck built later leaves it out, also in a new game
        await send("/api/host/game/restart");
        await send("/api/host/game/start");
        const game = await createGameDocument(store).get();
        const cards = [
          game.table!.turn.card,
          ...game.table!.deck,
          ...game.players.flatMap((p) => p.timeline),
        ];
        expect(cards.map(({ trackId }) => trackId)).not.toContain(
          first.trackId,
        );
      });

      it("undo brings the song back into the turn and out of the disabled list", async () => {
        await ready();
        await bigDeck();
        await send("/api/host/game/start");
        const first = await secretCard();
        await send("/api/host/game/disable-song", { turnId: await songId() });

        expect(
          (await send("/api/host/game/undo", { move: "disable", depth: 1 }))
            .status,
        ).toBe(204);

        expect(await disabledList()).toEqual([]);
        expect((await secretCard()).trackId).toBe(first.trackId);
      });

      it("the player skip for a token leaves the song enabled", async () => {
        const { ola } = await ready();
        await bigDeck();
        await send("/api/host/game/start");
        await send("/api/player/skip", {}, as(ola));

        expect(await disabledList()).toEqual([]);
      });

      it("refuses a second click with the old song id: it disables one song only (stale-turn)", async () => {
        await ready();
        await bigDeck();
        await send("/api/host/game/start");
        const first = await secretCard();
        const old = await songId();
        await send("/api/host/game/disable-song", { turnId: old });

        expect(
          await errorOf(
            await send("/api/host/game/disable-song", { turnId: old }),
          ),
        ).toEqual([400, "stale-turn"]);
        expect(await disabledList()).toEqual([first.trackId]);
        expect((await send("/api/host/game/disable-song", {})).status).toBe(
          400,
        );
      });

      it("is refused while paused", async () => {
        await ready();
        await bigDeck();
        await send("/api/host/game/start");
        await send("/api/host/game/pause");

        expect(
          await errorOf(
            await send("/api/host/game/disable-song", {
              turnId: await songId(),
            }),
          ),
        ).toEqual([400, "paused"]);
        expect(await disabledList()).toEqual([]);
      });
    });

    it("trades 3 tokens for a card on another phone turn and shows it on the TV", async () => {
      const { kasia, ola } = await ready();
      await bigDeck();
      await send("/api/host/game/start");
      await earnToken(ola);
      await send("/api/host/game/next");
      const calls = music.calls.length;
      expect(tokensOf(await hostView(), ola.playerId)).toBe(3);

      expect((await send("/api/player/trade", {}, as(ola))).status).toBe(204);

      const view = await hostView();
      expect(tokensOf(view, ola.playerId)).toBe(0);
      expect(
        view.players.find((p) => p.id === ola.playerId)!.timeline,
      ).toHaveLength(3);
      expect(view.table!.trade).toMatchObject({
        id: 1,
        playerId: ola.playerId,
      });
      expect(view.table!.turn.playerId).toBe(kasia.playerId);
      // The turn and its song are not touched
      expect(music.calls).toHaveLength(calls);
      expect(JSON.stringify(view)).not.toContain((await secretCard()).trackId);
      expect((await phoneView(kasia)).table!.trade).toEqual(view.table!.trade);
    });

    it("refuses a trade with 2 tokens, while paused, or with an empty deck", async () => {
      const { kasia, ola } = await ready();
      await send("/api/host/game/start");
      expect(
        await errorOf(await send("/api/player/trade", {}, as(kasia))),
      ).toEqual([400, "no-tokens"]);
      await earnToken(ola);
      // The 4-card deck is used up by the next turn
      await send("/api/host/game/next");
      expect(
        await errorOf(await send("/api/player/trade", {}, as(ola))),
      ).toEqual([400, "deck-empty"]);
      await send("/api/host/game/pause");
      expect(
        await errorOf(await send("/api/player/trade", {}, as(ola))),
      ).toEqual([400, "paused"]);
      expect(tokensOf(await hostView(), ola.playerId)).toBe(3);
    });
  });

  describe("game end", () => {
    const SALON = { deviceId: "sonos-salon" };
    const as = (seat: Seat) => ({ "X-Player-Token": seat.token });
    /** The active player locks in the first gap and the host presses "Next". */
    const playTurn = async (seats: Seat[]): Promise<number> => {
      const view = await hostView();
      const active = seats.find(
        ({ playerId }) => playerId === view.table!.turn.playerId,
      )!;
      await send("/api/player/lock-in", { gap: 0 }, as(active));
      return (await send("/api/host/game/next")).status;
    };

    it("saves the target in the lobby (5-15) and refuses it during a game", async () => {
      expect((await hostView()).target).toBe(10);
      expect((await send("/api/host/game/target", { target: 7 })).status).toBe(
        204,
      );
      expect((await hostView()).target).toBe(7);
      expect((await send("/api/host/game/target", { target: 4 })).status).toBe(
        400,
      );
      expect((await send("/api/host/game/target", { target: 16 })).status).toBe(
        400,
      );
      await ready();
      await send("/api/host/game/start");
      expect((await hostView()).table?.target).toBe(7);
      expect(
        await errorOf(await send("/api/host/game/target", { target: 9 })),
      ).toEqual([400, "already-started"]);
    });

    it("saves the settings in the store, in the lobby and during a game, and refuses a time out of 5-180 s", async () => {
      expect((await hostView()).settings).toEqual({
        times: {
          gapPick: 60,
          titleVoice: 10,
          titleType: 20,
          steal: 10,
          thiefPick: 10,
          autoNext: 20,
        },
        answerMode: "type",
        songStart: 30,
      });
      expect(
        (
          await send("/api/host/game/settings", {
            times: { gapPick: 90 },
            answerMode: "voice",
            songStart: 0,
          })
        ).status,
      ).toBe(204);
      await ready();
      await send("/api/host/game/start");
      expect(
        (await send("/api/host/game/settings", { times: { autoNext: 30 } }))
          .status,
      ).toBe(204);

      const saved = {
        times: {
          gapPick: 90,
          titleVoice: 10,
          titleType: 20,
          steal: 10,
          thiefPick: 10,
          autoNext: 30,
        },
        answerMode: "voice",
        songStart: 0,
      };
      expect((await hostView()).settings).toEqual(saved);
      expect((await createGameDocument(store).get()).settings).toEqual(saved);
      expect(
        (await send("/api/host/game/settings", { times: { titleType: 4 } }))
          .status,
      ).toBe(400);
      expect(
        (await send("/api/host/game/settings", { times: { titleVoice: 181 } }))
          .status,
      ).toBe(400);
      expect(
        (await send("/api/host/game/settings", { answerMode: "sing" })).status,
      ).toBe(400);
      expect(
        (await send("/api/host/game/settings", { songStart: 91 })).status,
      ).toBe(400);
      expect((await hostView()).settings).toEqual(saved);
    });

    it("ends the game when the deck runs out, stops the music and sends everybody the ranking", async () => {
      const seats = Object.values(await ready());
      await send("/api/host/game/start");
      expect(await playTurn(seats)).toBe(204);
      expect((await hostView()).phase).toBe("playing");
      expect(await playTurn(seats)).toBe(204);

      const view = await hostView();
      expect(view.phase).toBe("ended");
      expect(view.standings).toHaveLength(2);
      expect(music.calls.at(-1)).toEqual({ action: "pause", ...SALON });
      expect((await phoneView(seats[0])).standings).toEqual(view.standings);
      expect(await errorOf(await send("/api/host/game/next"))).toEqual([
        400,
        "not-playing",
      ]);
      expect(
        await errorOf(await send("/api/player/trade", {}, as(seats[0]))),
      ).toEqual([400, "not-playing"]);
    });

    it("plays again: the same seats and target in the lobby, then a new start", async () => {
      const seats = Object.values(await ready());
      await send("/api/host/game/start");
      await playTurn(seats);
      await playTurn(seats);
      expect((await hostView()).phase).toBe("ended");

      expect((await send("/api/host/game/restart")).status).toBe(204);

      const lobby = await hostView();
      expect(lobby).toMatchObject({
        phase: "lobby",
        table: null,
        standings: null,
      });
      expect(lobby.players.map(({ timeline }) => timeline.length)).toEqual([
        0, 0,
      ]);
      expect((await phoneView(seats[0])).me.id).toBe(seats[0].playerId);
      expect(await errorOf(await send("/api/host/game/restart"))).toEqual([
        400,
        "not-playing",
      ]);
      expect((await send("/api/host/game/start")).status).toBe(204);
      expect((await hostView()).phase).toBe("playing");
    });
  });
});
