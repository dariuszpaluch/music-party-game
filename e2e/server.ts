// App server for the Playwright tests: started by `webServer` in playwright.config.ts.
// Tests run in parallel and the app has one game, so each test gets its own app ("tenant") with an in-memory
// store. The `e2e-tenant` cookie picks it; an API call without a known tenant gets a 404.
import { KvStore } from '@home/core';
import { randomUUID } from 'crypto';
import express, { type Express } from 'express';
import type { ServerResponse } from 'http';
import path from 'path';
import { createApp } from '../src/server/app';
import { createGameDocument } from '../src/server/game/gameStore';
import { createFakeMusicBrainz } from '../src/server/years/fakeMusicBrainz';
import { E2E_HOST_KEY, TENANT_COOKIE } from './constants';

const HOST = '127.0.0.1';
const ROOT_DIR = path.resolve(__dirname, '../build');
const HTTP_NOT_FOUND = 404;
/** Three small editions that share a track and have rows without a link or a year. */
const DECKS_DIR = path.resolve(__dirname, '../src/server/decks/fixtures');
const MUSICBRAINZ_DELAY_MS = 400;
const KEEP_ALIVE_MS = 120_000;

/** `streams`: the open SSE responses, so a test can cut them like a lost Wi-Fi does. */
type Tenant = { app: Express; store: KvStore; streams: Set<ServerResponse> };

/**
 * A new app over an empty in-memory store.
 * @param stealMs - Length of the steal window; 0 (the default) means no window, so a lock-in reveals at once.
 * @returns the tenant.
 */
const createTenant = (stealMs = 0): Tenant => {
  const store = new KvStore(':memory:');
  return {
    app: createApp({
      store,
      rootDir: ROOT_DIR,
      hostKey: E2E_HOST_KEY,
      decksDir: DECKS_DIR,
      stealMs,
      // Finds nothing, after a pause, so the check shows as running first and the track ends up unsure
      musicBrainz: createFakeMusicBrainz({}, MUSICBRAINZ_DELAY_MS),
    }),
    store,
    streams: new Set(),
  };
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
    tenants.set(id, createTenant(Number(req.query.stealMs) || 0));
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
  // The song of the current turn, so a test can type the right answer before the reveal (no browser may see it)
  server.get('/__e2e/turn-card', async (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');
    if (!tenant) return void res.sendStatus(HTTP_NOT_FOUND);
    const { title, artist, year } = (await createGameDocument(tenant.store).get()).table?.turn.card ?? {};
    res.json({ title, artist, year });
  });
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
