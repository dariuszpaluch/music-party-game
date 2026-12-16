import type { Server } from "http";
import type { AddressInfo } from "net";
import path from "path";

import type { HostView, Seat } from "../../shared/game";
import { createApp, stopApp } from "../app";
import { KvStore } from "../core";
import { createFakeMusic } from "../music/fakeMusic";
import { createGameDocument } from "./gameStore";
import { placementIsRight } from "./turn";

const HOST: Record<string, string> = {};
/** A window that never ends by itself in a test. */
const WINDOW_MS = 600_000;

describe("host-play routes (a turn of a player without a phone)", () => {
  let store: KvStore;
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;

  beforeEach(async () => {
    store = new KvStore(":memory:");
    app = createApp({
      store,
      rootDir: path.join(__dirname, "../.."),
      version: "test",
      pageAssets: () => ({ js: "/x.js", css: [] }),
      music: createFakeMusic(),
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
  const errorOf = async (res: Response) => [
    res.status,
    ((await res.json()) as { error: string }).error,
  ];
  const state = () => createGameDocument(store).get();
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
    abort.abort();
    return JSON.parse(/event: view\ndata: (.*)\n\n/.exec(text)![1]) as HostView;
  };
  /** What a host click carries: the id of the song of the turn (the same hash as the views). */
  const turnId = async (): Promise<string> =>
    (await hostView()).turnId ?? "none";

  /** Spotify, speaker and decks set, then the given players added (no phone) or joined (phone), and the game started. */
  const started = async (noPhone: string[], phone: string[] = []) => {
    const seats: Seat[] = [];
    for (const name of phone)
      seats.push(
        (await (await send("/api/join", { name }, {})).json()) as Seat,
      );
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
    expect((await send("/api/host/game/start")).status).toBe(204);
    const game = await state();
    const { turn } = game.table!;
    const timeline = game.players.find(
      ({ id }) => id === turn.playerId,
    )!.timeline;
    const right = [0, 1].find((gap) =>
      placementIsRight(timeline, gap, turn.card.year),
    )!;
    const other = game.players.find(({ id }) => id !== turn.playerId)!;
    return {
      seats,
      activeId: turn.playerId,
      card: turn.card,
      right,
      otherId: other.id,
    };
  };

  it("plays the four steps: gap, answer, steal for a player and the reveal, with an undo for each", async () => {
    const { activeId, card, right, otherId } = await started([
      "Babcia",
      "Dziadek",
      "Ciocia",
    ]);
    const id = await turnId();

    // Step 1: the gap. A stale turn id is refused.
    expect(
      await errorOf(
        await send("/api/host/game/host-play/pick", {
          turnId: "old",
          gap: right,
        }),
      ),
    ).toEqual([400, "stale-turn"]);
    expect(
      (await send("/api/host/game/host-play/pick", { turnId: id, gap: right }))
        .status,
    ).toBe(204);
    expect((await state()).table!.turn).toMatchObject({
      step: "guessing",
      gap: right,
    });

    // Step 2: the answer opens the steal window (the other player has tokens)
    const lock = {
      turnId: id,
      gap: right,
      title: card.title,
      artist: card.artist,
    };
    expect((await send("/api/host/game/host-play/lock-in", lock)).status).toBe(
      204,
    );
    expect((await state()).table!.turn.step).toBe("stealing");

    // Step 3: the host steals for the other player, who picks a gap
    expect(
      await errorOf(
        await send("/api/host/game/host-play/steal/claim", {
          turnId: id,
          playerId: activeId,
        }),
      ),
    ).toEqual([400, "own-turn"]);
    expect(
      (
        await send("/api/host/game/host-play/steal/claim", {
          turnId: id,
          playerId: otherId,
        })
      ).status,
    ).toBe(204);
    expect((await state()).players.find((p) => p.id === otherId)!.tokens).toBe(
      1,
    );
    expect(
      await errorOf(
        await send("/api/host/game/host-play/end-steal", { turnId: id }),
      ),
    ).toEqual([400, "not-stealing"]);
    expect(
      (
        await send("/api/host/game/host-play/steal", {
          turnId: id,
          playerId: otherId,
          gap: 1 - right,
        })
      ).status,
    ).toBe(204);
    expect((await state()).table!.turn.steals).toEqual([
      { playerId: otherId, gap: 1 - right },
    ]);

    // Step 4: the reveal; the typed answer is right, so the token came by itself
    expect(
      (await send("/api/host/game/host-play/end-steal", { turnId: id })).status,
    ).toBe(204);
    const revealed = await state();
    expect(revealed.table!.turn).toMatchObject({
      step: "revealed",
      outcome: "right",
    });
    expect(revealed.players.find((p) => p.id === activeId)!.tokens).toBe(3);

    // Undo goes back one step at a time: the reveal, the steal pick, the claim, the lock-in
    for (const [move, step] of [
      ["reveal", "stealing"],
      ["steal", "stealing"],
      ["steal", "stealing"],
      ["lock-in", "guessing"],
    ] as const) {
      const { undo } = await hostView();
      expect(undo?.move).toBe(move);
      expect(
        (await send("/api/host/game/undo", { move, depth: undo?.depth }))
          .status,
      ).toBe(204);
      expect((await state()).table!.turn.step).toBe(step);
    }
    expect((await state()).table!.turn.gap).toBe(right);
  });

  it("trades 3 tokens for a card for a player without a phone, and undoes it", async () => {
    const { activeId, card, right } = await started([
      "Babcia",
      "Dziadek",
      "Ciocia",
    ]);
    const id = await turnId();
    expect(
      await errorOf(
        await send("/api/host/game/host-play/trade", { playerId: activeId }),
      ),
    ).toEqual([400, "no-tokens"]);
    // A right answer gives the third token
    const lock = {
      turnId: id,
      gap: right,
      title: card.title,
      artist: card.artist,
    };
    await send("/api/host/game/host-play/lock-in", lock);
    await send("/api/host/game/host-play/end-steal", { turnId: id });
    expect(
      (await state()).players.find((p) => p.id === activeId),
    ).toMatchObject({ tokens: 3 });

    expect(
      (await send("/api/host/game/host-play/trade", { playerId: activeId }))
        .status,
    ).toBe(204);
    const after = (await state()).players.find((p) => p.id === activeId)!;
    expect(after.tokens).toBe(0);
    expect(after.timeline).toHaveLength(3);

    expect(
      (await send("/api/host/game/undo", { move: "trade", depth: 3 })).status,
    ).toBe(204);
    expect(
      (await state()).players.find((p) => p.id === activeId),
    ).toMatchObject({ tokens: 3 });
  });

  it("lets a phone steal on the turn of a player without a phone", async () => {
    // The turn order is fixed by `random`: the player added by hand plays first when added first
    const { seats, activeId, card, right } = await started(
      ["Babcia"],
      ["Kasia"],
    );
    const kasia = { "X-Player-Token": seats[0].token };
    const id = await turnId();
    expect((await state()).players.find((p) => p.id === activeId)!.phone).toBe(
      false,
    );

    await send("/api/host/game/host-play/lock-in", {
      turnId: id,
      gap: right,
      title: card.title,
      artist: card.artist,
    });
    expect((await send("/api/player/steal/claim", {}, kasia)).status).toBe(204);
    expect(
      (await send("/api/player/steal", { gap: 1 - right }, kasia)).status,
    ).toBe(204);
    expect((await state()).table!.turn.steals).toEqual([
      { playerId: seats[0].playerId, gap: 1 - right },
    ]);
  });

  it("refuses a player with a phone", async () => {
    const { seats, activeId } = await started([], ["Kasia", "Ola"]);
    const id = await turnId();

    expect(
      await errorOf(
        await send("/api/host/game/host-play/pick", { turnId: id, gap: 0 }),
      ),
    ).toEqual([400, "has-phone"]);
    expect(
      await errorOf(
        await send("/api/host/game/host-play/lock-in", { turnId: id, gap: 0 }),
      ),
    ).toEqual([400, "has-phone"]);
    expect(
      await errorOf(
        await send("/api/host/game/host-play/trade", {
          playerId: seats[0].playerId,
        }),
      ),
    ).toEqual([400, "has-phone"]);
    expect(
      await errorOf(
        await send("/api/host/game/host-play/steal/claim", {
          turnId: id,
          playerId: activeId,
        }),
      ),
    ).toEqual([400, "has-phone"]);
  });
});
