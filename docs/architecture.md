# Architecture

A map of the code, the rules it must keep and the parts every feature shares. It gives names to search for, not links. What each feature does: [features/](features/README.md).

## Codemap

- `src/main.ts`, `src/config.ts` - start-up and the one place that reads the environment (`config`). `src/dev.ts` - dev only (click log, `dev-logs/dev.log`).
- `src/server/app.ts` - `createApp`: wires everything; `changeGame` is the one way to change the game. `actionLog.ts` - `requestLog`, one line per action.
- `src/server/game/` - the rules, pure functions on `GameState` (`state.ts`). Search for `changeGame`, `settleClock`, `checkAnswer`, `recordUndo`. Around them: the routes and the store (`gameRoutes.ts`, `gameStore.ts`), the views (`views.ts`), the music effects (`turnEffects.ts`) and the clock timer (`clockTimer.ts`).
- `src/server/realtime/hub.ts` - `createHub`: the SSE streams. `host/hostRoutes.ts`, `player/playerRoutes.ts` - the streams, the join link, the seat token (`requireSeat`) and its cookie (`SEAT_COOKIE`).
- `src/server/security/` - the request checks (`requestGuards`: Host allow-list, same Origin, JSON on POST), the optional host key (`hostKey.ts`), the caps (`limits.ts`, `createWindowLimit`) and the cookie helpers.
- `src/server/decks/` - `loadEditions`, `buildDeck`, `deckRoutes`, `createDeckLoader` (the card data of a deck with only Spotify links, around the rules). `songs/` - `createDisabledSongs`, `createSongEdits`. `years/` - `assessYear`, `saveYear`, `createMusicBrainz`. `text/normalize.ts` - title and artist matching.
- `src/server/core/` - the shared server parts, imported through its `index.ts`: `createAppServer` (security headers, gzip, static files, `/healthz`, the Sentry tunnel), `initErrorTracking` (on only with `SENTRY_DSN`), `HttpError` and `parseWith`, `pwaManifest`, `getPort`, `requireEnv`, and the kv store (`KvStore`, `KvDocument`, `getAppStore`, nightly backups in `kv/maintenance.ts`). The Sentry browser files it serves are in `vendor/`.
- `src/server/music/` - `MusicBackend` (`musicPlayer.ts`): `createSpotifyMusic`, `createFakeMusic`; `createCoverLookup`; `musicRoutes`. `web/pageAssets.ts` - the built page.
- `src/shared/` - types and limits that both sides read: `game.ts` (view types, `VIEW_EVENT`, `UNDO_LIMIT`), `ranking.ts`, `years.ts`, `songs.ts`, `avatars.ts`.
- `src/frontend/app/app.ts` - picks the screen by address (`/admin` = host, else phone). `host/` (`HostScreen`, `host/game/`) and `phone/` (`PhoneScreen`, `gameScreen`, `watchStage`) hold no game rules, only what to show. `shared/` - `useViewStream`, `postAction`, `i18n.ts`. `ui/` - the design system.
- `src/simulation/` - random games through the HTTP API in Jest: `harness.ts` (`Sim`), `*Moves.ts`, `allInvariants.ts`, `leaks.ts`.
- `e2e/` - Playwright. `server.ts` - one app per test (tenant, in-memory store, `/__e2e/` seams). `support.ts` - the `Party` fixture. `partyTable.ts`, `table.ts` - game set-up helpers.

## Invariants

- Only the server changes the game. A screen sends a request (`postAction`) and shows the next view. Every change goes through `changeGame`; a change that throws (`refuse`) saves nothing.
- No view holds the current song before the reveal: not the title, artist, year, cover or Spotify id, and not the answer text. The decks (`deck`, `upcoming`), the discard pile and the seat tokens are in no view. The host's song list leaves the song of the turn out until the reveal (`listedRow`).
- The rules get only complete cards (title, artist, year). Cards a deck file gives only as a Spotify link are loaded outside the rules (`deckLoader.ts`); a failed one leaves the deck. The loader writes the game with `saveChange`, without `changeGame`: it touches no clock and no view.
- Spotify data does not outlive the game: it lives only in the game's cards, and the unsure years with a Spotify year are deleted when the host leaves the game or starts a new one (`forgetSpotifyYears`). The action log writes a card with Spotify data as its track id only (`describeChange`). Code: `views.ts`. Test: `simulation/leaks.ts` (`noSongBeforeReveal`) and the party specs.
- A phone view never holds `problem` (the music error): the host fixes it. The gap the active player selects is public on purpose: the table of every view shows it.
- A host click that names a turn (`turnId`, the random `turn.id`) acts only on that turn. After the turn moved on, the click changes nothing (refused as `stale-turn`, or ignored). The undo has the same guard (`stale-undo`, by `depth`).
- Rules are pure: state in, state out. Time and random are injected (`now`, `random`), so tests and the simulator control them. Music and timers are effects around the rules.
- The game clock never moves by itself in a test. A test or the simulator ends a clock on purpose (`party.endClock()`, `clockMoves.ts`).
- The host API has no login unless `HOST_KEY` is set: the game runs only at home. A phone acts only with its seat token.
- Every request passes `requestGuards` (`createAppServer` runs them first, files and `/healthz` too):
  - The `Host` header must be an IP address, `localhost` or the host of `MUSIC_PARTY_PUBLIC_URL` or of `MUSIC_PARTY_LOGIN_URL`, on any port (403). This stops DNS rebinding: a web page of another site that points its name at the server. The Spotify login keeps working: it uses `127.0.0.1` in dev, and `MUSIC_PARTY_LOGIN_URL` (default: the public URL) in production.
  - A request with an `Origin` of another host is refused (403). A request with no `Origin` passes (a same-origin GET, curl).
  - Every POST needs `Content-Type: application/json` (415), except the error tunnel, whose SDK sends its own type.
- With `HOST_KEY` set, `/admin` answers 401 (the page still loads) and every `/api/host/*` route answers 401 `host-key` until the browser holds the key cookie. The host types the key once in the form of `HostGate`; `POST /api/host-key` checks it with `timingSafeEqual` and sets `mp_host_key` (HttpOnly, SameSite=Strict, Path=/). The key is never in a URL. The cookie has no `Secure` flag: the game runs on plain http at home, where a browser does not store a Secure cookie.
- The seat token goes in the `X-Player-Token` header, and in the `mp_seat` cookie for the stream only (EventSource cannot send headers, and a token in the URL would reach logs and the error tracker). The cookie is HttpOnly, SameSite=Strict, Path=/api/player. The join sets it; a reloaded phone sets it again with `POST /api/player/session` from the token in localStorage, before it opens the stream.
- Caps (`security/limits.ts`, global, not per IP: behind a proxy all phones share one address): 50 open streams (503 `busy`), 30 joins a minute (429 `too-many-joins`, the phone shows it), 10 host key tries a minute (429).
- The error tracker never gets secrets: `errorTracking.ts` drops authorization and cookie headers, cookies and bodies, and replaces the value of the query keys `token`, `key`, `code` and `state` with `[redacted]` in event URLs, query strings and breadcrumbs.
- Test seams (`/__e2e/`) live in `e2e/server.ts`, never in `src/`.

## Cross-cutting

- **Game state and kv.** One kv document `game` (`createGameDocument`, `gameSchema`). `changeGame` also waits for a loading card when the deck is empty (`deckLoader.ready`) and starts the background refill after a draw. Old saved games read with defaults, so a schema change must stay readable. Other documents: `decks`, `music`, `spotify-auth`, `years`, `songEdits`, `disabledSongs`. All live in `DATA_DIR/store.sqlite`. Keep the file name and the keys: a rename loses the saved data.
- **Views per role.** `hostView` for the TV, `playerView` for a phone, `{ removed: true }` for a removed seat. After each change `hub.publish` sends each stream its own view (event `view`). The browser side is `useViewStream`.
- **Clocks.** `settleClock` runs after every change and gives the step its clock (`gapPick`, `ask`, `title`, `thiefPick`, `autoNext`; the steal window has its own fields). `createClockTimer` arms one timer for the next deadline (`nextDeadline`) and applies `finishClocks` when it fires. Views carry `remainingMs`; a screen counts down on its own clock.
- **Undo.** `recordUndo` wraps a move and saves a snapshot of the game before it, with the cards the move drew. `undoLast` restores it. A move that changes nothing adds no step.
- **Settings.** `GameSettings` (times, answer mode, song start) live in the game document. `clockMs` and `timerMs` read them. The environment is read only in `config.ts`.
## Decisions and limits

Server wiring (`app.ts`, `actionLog.ts`):

- `changeWith` in `createApp` builds `changeGame` and `endGameChange`. Every change runs `settleClock`, then `clockTimer.sync`. A deck with only Spotify links gets its cards around the change (`deckLoader`), so the rules never wait for the network. `endGameChange` never waits for Spotify.
- At start-up the app arms the clock timer again from the saved deadlines. It does not wait for a card: with Spotify down, the clock still runs. It also forgets the Spotify data of a finished game (`forgetSpotifyData`: the unsure years and the cached covers). A game in the lobby forgets only the years. A restart leaves the end screen as "Zakończ grę" does, so it needs no resume.
- `GET /api/host/session` is the first call of the host screen: a 401 shows the key form.
- The manifest background is the CSS `--bg` value, because the manifest cannot read CSS tokens. The maskable icon has its own file (the mark sits inside the safe circle).
- The action log never writes the body keys `token`, `secret`, `password`, `code` and `key`. A song edit logs only its keys: its fields are prefilled with Spotify data. The log reads the player's name after the answer, because a join has no seat before it. A GET logs the path only, never the query.

Core (`src/server/core/`):

- The Sentry SDK is loaded lazily (`loadSentry`): it costs about 40 MiB, so an app without a DSN must never load it. `PRIVATE_DATA_COLLECTION` switches off everything Sentry 11 collects by default (it has no `sendDefaultPii`). `selectIntegrations` drops console breadcrumbs (log lines can hold request data) and sessions (GlitchTip does not need them). It sets unhandled rejections to `strict`: the process logs and exits, as plain Node does. There is no tracing and no trace header on outgoing requests (`tracePropagationTargets: []`). Errors are captured by hand with `captureError`: app code calls it and never imports Sentry.
- `DSN_PATTERN` accepts only the shape that Sentry's own parser keeps unchanged. Then the DSN that the page gets equals the `dsn` in the envelope header, which the tunnel compares. A bad DSN is logged once and means "off": it must not crash the app at boot.
- The error tunnel (`errorTunnel.ts`) reads the body with `express.raw` for any content type (the SDK sends `text/plain`), and `createAppServer` mounts it before `express.json`. The body is copied to a `Uint8Array` because the DOM `BodyInit` type (the e2e tsconfig uses the DOM lib) takes no `Buffer`. A failed forward is a log line and not `captureError`: the tunnel would report itself through itself. It copies `retry-after` and `x-sentry-rate-limits` to the browser, so the SDK backs off. The limits (200 KiB, 30 requests a minute, 5 s) fit the public DSN: anyone can call the tunnel. The rate limit is shared: behind a proxy `req.ip` is the proxy, and a client's `X-Forwarded-For` must not choose its own bucket.
- `GET /healthz` always answers 200, so Docker never restarts the app for a backup problem. The uptime monitor reads `"status":"ok"` in the body. A backup is stale after 26 hours (one runs each night). The check does not report its own errors: Docker calls it every 30 s, and the nightly job reports its own.
- `createAppServer` order: the request guards, security headers, gzip (Express does not compress, and not every entrance has a proxy that does), the error tunnel, `express.json`, then static files. `/public/assets` is `immutable` for a year: Vite names those files with a content hash. The `ejs` engine is set by hand, so Express uses the `ejs` of this package and not a hoisted version. `vendor/` is three levels below `src/server/core` and `build/server/core`, so the same path works in dev, in tests and in the Docker image. `sendCoreScript` allows dot folders: `sendFile` answers 404 for them otherwise.
- The CSP lists every directive that can be extended (`BASE_CSP`), so an extra source never replaces the `default-src` fallback. `style-src` has `'unsafe-inline'` because pages set `style=` in HTML strings, and CSS cannot run code. `X-Frame-Options` follows `frame-ancestors` for old browsers. Express answers its own 404 with `default-src 'none'`.
- The PWA manifest offers the maskable icon only for an icon that keeps its content in the safe zone.
- `buildVersion` hashes the client files in code-point order, so every machine gets the same id, also after a restart. The error tracking release is that id: the server and the page report the same release. `requireEnv` throws in production at start-up, so a missing value shows at deploy and not at first use.
- `DATA_DIR` must be a mounted volume in production: the container layer is lost at the next deploy (`isMountPoint` reads `/proc/self/mountinfo`; field 5 is the mount point, a space is written as `\040`). `KvStore` sets `secure_delete`, so a replaced value does not stay in a free page of the file (the Spotify rules forbid keeping that data). A backup is written to a temp file, flushed to disk (`flushToDisk`) and renamed: a power cut cannot leave an empty backup, and a reader never sees a half-written one. The `KvStore` upgrade from schema 1 drops its history, tombstones and change cursor.
- Message `DATA_TOO_LARGE_MESSAGE` is Polish because the screens show the server message as it is. A kv value over its limit is reported to the error tracker: the data outgrew the limit.

Security (`src/server/security/`):

- `hostKeyMatches` hashes both sides with SHA-256 before `timingSafeEqual`: the lengths are equal and the length of the key leaks nothing. Compare keys only with it.
- Why the caps are as they are: a party has about 12 phones and a few host screens, and a reconnecting phone holds two streams for a moment, so about 30 streams is the busiest real use (cap 50). 12 phones join in a minute with a few retries after a typo (cap 30, failed tries count too). 10 host key tries a minute are enough for a typo and too few to guess a key.
- `HOST_HEADER` accepts a host name or a bracketed IP with an optional port. A Host header with user info or a path is refused. The error tunnel path is exempt from the JSON check because the browser SDK sends its own content type.
