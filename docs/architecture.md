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
