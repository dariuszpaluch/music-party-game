// App server for the Playwright tests: started by `webServer` in playwright.config.ts.
// Tests run in parallel and the app has one game, so each test gets its own app ("tenant") with an in-memory
// store. The `e2e-tenant` cookie picks it; an API call without a known tenant gets a 404.
import { KvStore } from '@home/core';
import { randomUUID } from 'crypto';
import express, { type Express } from 'express';
import type { ServerResponse } from 'http';
import path from 'path';

import { createApp } from '../src/server/app';
import type { ClockTimer } from '../src/server/game/clockTimer';
import { createGameDocument } from '../src/server/game/gameStore';
import { createFakeMusicBrainz } from '../src/server/years/fakeMusicBrainz';
import { TENANT_COOKIE } from './constants';
import { seededRandom } from './seed';

const HOST = '127.0.0.1';
const ROOT_DIR = path.resolve(__dirname, '../build');
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
/** Three small editions that share a track and have rows without a link or a year. */
const DECKS_DIR = path.resolve(__dirname, '../src/server/decks/fixtures');
const MUSICBRAINZ_DELAY_MS = 400;
const MUSICBRAINZ_KOMBI_YEAR = 1990;
const KEEP_ALIVE_MS = 120_000;
/** The turn clocks (gap pick) of a test game: they never run out by themselves, a test ends one with `party.endClock()`. */
const OPEN_CLOCK_MS = 600_000;
/** A 1x1 pixel PNG. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * `streams`: the open SSE responses, so a test can cut them like a lost Wi-Fi does. `window.ms`: the steal window of
 * the next lock-in, which a test can change in the middle of a game. `clock.offset`: how far the game's clock is ahead
 * of the real one, so a test can end a steal window or a turn clock without waiting for it.
 */
type Tenant = {
  app: Express;
  store: KvStore;
  streams: Set<ServerResponse>;
  window: { ms: number };
  clock: { offset: number };
  clockTimer: ClockTimer;
};

/** The cover URL of a track when a test asks for covers: on this server, so the browser needs no other host. */
const coverUrl = (trackId: string): string => `/__e2e/cover/${trackId}.jpg`;

/**
 * A new app over an empty in-memory store.
 * @param stealMs - Length of the steal window; 0 (the default) means no window, so a lock-in reveals at once.
 * @param seed - Fixes the deck order and the turn order of the game; 0 (the default) means random.
 * @param covers - Give every revealed track a cover URL (default: no cover, the reveal shows a placeholder).
 * @returns the tenant.
 */
const createTenant = (stealMs = 0, seed = 0, covers = false): Tenant => {
  const store = new KvStore(':memory:');
  const window = { ms: stealMs };
  const clock = { offset: 0 };
  const got: { clockTimer?: ClockTimer } = {};
  const app = createApp({
    store,
    rootDir: ROOT_DIR,
    decksDir: DECKS_DIR,
    stealMs: () => window.ms,
    clockMs: OPEN_CLOCK_MS,
    now: () => new Date(Date.now() + clock.offset),
    onClockTimer: (timer) => {
      got.clockTimer = timer;
    },
    random: seed ? seededRandom(seed) : undefined,
    covers: covers ? async (trackId) => coverUrl(trackId) : undefined,
    // After a pause, so the check shows as running first. Kombi: MusicBrainz says 1990, the CSV 1984 - an unsure year
    // with a conflict for the song editor
    musicBrainz: createFakeMusicBrainz(
      {
        'Słodkiego miłego życia|Kombi': [
          { title: 'Słodkiego miłego życia', artist: 'Kombi', score: 100, year: MUSICBRAINZ_KOMBI_YEAR },
        ],
      },
      MUSICBRAINZ_DELAY_MS,
    ),
  });
  if (!got.clockTimer) throw new Error('createApp did not give the clock timer');
  return { app, store, streams: new Set(), window, clock, clockTimer: got.clockTimer };
};

/**
 * The tenant id of a request.
 * @param cookie - The `Cookie` header.
 * @returns the id, or undefined without the tenant cookie.
 */
const tenantOf = (cookie: string | undefined): string | undefined =>
  cookie?.match(new RegExp(`(?:^|;\\s*)${TENANT_COOKIE}=([\\w-]+)`))?.[1];

/** Serves the built app on E2E_PORT, one tenant per test. */
const main = (): void => {
  const port = Number(process.env.E2E_PORT);
  if (!Number.isInteger(port)) throw new Error('E2E_PORT is not set');
  const tenants = new Map<string, Tenant>();
  // Pages, files and /healthz are the same for every tenant. WebKit loads some files without cookies.
  const files = createTenant();

  const server = express();
  server.post('/__e2e/tenants', (req, res) => {
    const id = randomUUID();
    tenants.set(
      id,
      createTenant(Number(req.query.stealMs) || 0, Number(req.query.seed) || 0, req.query.covers === '1'),
    );
    res.json({ id });
  });
  // The test is over: free its store
  server.delete('/__e2e/tenants/:id', (req, res) => {
    const tenant = tenants.get(req.params.id);
    tenants.delete(req.params.id);
    tenant?.store.close();
    res.status(tenant ? 204 : HTTP_NOT_FOUND).end();
  });
  // Cuts every open stream of the test's game: the phone sees a dropped connection, as after a Wi-Fi loss
  server.post('/__e2e/streams/drop', (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');
    if (!tenant) return void res.sendStatus(HTTP_NOT_FOUND);
    tenant.streams.forEach((stream) => stream.socket?.destroy());
    tenant.streams.clear();
    res.sendStatus(204);
  });
  // Changes the steal window for the next lock-in, so a test waits only in the turns where it steals
  server.post('/__e2e/steal-ms', (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');
    if (!tenant) return void res.sendStatus(HTTP_NOT_FOUND);
    tenant.window.ms = Number(req.query.ms) || 0;
    res.sendStatus(204);
  });
  // Ends the open steal window now: the game's clock jumps to its end, and the timer reveals at once. A test sets a
  // window that never ends by itself, so the clicks of a slow phone never race the reveal.
  server.post('/__e2e/steal/end', async (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');
    if (!tenant) return void res.sendStatus(HTTP_NOT_FOUND);
    const turn = (await createGameDocument(tenant.store).get()).table?.turn;
    if (turn?.step !== 'stealing' || turn.stealEndsAt == null) return void res.status(HTTP_CONFLICT).end();
    tenant.clock.offset += Math.max(0, turn.stealEndsAt - (Date.now() + tenant.clock.offset));
    await tenant.clockTimer.sync();
    res.sendStatus(204);
  });
  // Ends the running clock of the turn now (the gap pick: the card drops), like `/__e2e/steal/end`
  server.post('/__e2e/clock/end', async (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');
    if (!tenant) return void res.sendStatus(HTTP_NOT_FOUND);
    const endsAt = (await createGameDocument(tenant.store).get()).table?.turn.clock?.endsAt;
    if (endsAt == null) return void res.status(HTTP_CONFLICT).end();
    tenant.clock.offset += Math.max(0, endsAt - (Date.now() + tenant.clock.offset));
    await tenant.clockTimer.sync();
    res.sendStatus(204);
  });
  // The song of the current turn, so a test can type the right answer before the reveal (no browser may see it),
  // and the cards every phone can see: a leak check must not take their years and artists for a leak
  server.get('/__e2e/turn-card', async (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');
    if (!tenant) return void res.sendStatus(HTTP_NOT_FOUND);
    const state = await createGameDocument(tenant.store).get();
    const { title, artist, year, trackId } = state.table?.turn.card ?? {};
    const byId = new Map(state.players.map((player) => [player.id, player.name]));
    res.json({
      title,
      artist,
      year,
      trackId,
      cover: trackId && coverUrl(trackId),
      order: state.table?.order.map((id) => byId.get(id)),
      timelines: state.players.flatMap((player) => player.timeline),
    });
  });
  // The cover of a track: a one-pixel image, the test only follows the URL
  server.get('/__e2e/cover/:file', (_req, res) => void res.type('png').send(PIXEL));
  server.use((req, res, next) => {
    const id = tenantOf(req.headers.cookie);
    const tenant = id ? tenants.get(id) : req.path.startsWith('/api/') ? undefined : files;
    if (!tenant) return void res.status(HTTP_NOT_FOUND).json({ error: 'Unknown tenant' });
    if (req.path.endsWith('/events')) {
      tenant.streams.add(res);
      res.on('close', () => tenant.streams.delete(res));
    }
    tenant.app(req, res, next);
  });
  const listener = server.listen(port, HOST, () => console.info(`[e2e] music-party on http://${HOST}:${port}/`));
  // Node closes an idle keep-alive socket after 5 s; a long test could reuse it just as it closes (ECONNRESET)
  listener.keepAliveTimeout = KEEP_ALIVE_MS;
  listener.headersTimeout = KEEP_ALIVE_MS + 1000;
};

main();
