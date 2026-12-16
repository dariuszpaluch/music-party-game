# Architecture

A map of the code, the rules it must keep and the parts every feature shares. It gives names to search for, not links. What each feature does: [features/](features/README.md).

## Codemap

- `src/main.ts`, `src/config.ts` - start-up and the one place that reads the environment (`config`). `src/dev.ts` - dev only (click log, `dev-logs/dev.log`).
- `src/server/app.ts` - `createApp`: wires everything; `changeGame` is the one way to change the game. `actionLog.ts` - `requestLog`, one line per action.
- `src/server/game/` - the rules, pure functions on `GameState` (`state.ts`). Search for `changeGame`, `settleClock`, `checkAnswer`, `recordUndo`. Around them: the routes and the store (`gameRoutes.ts`, `gameStore.ts`), the views (`views.ts`), the music effects (`turnEffects.ts`) and the clock timer (`clockTimer.ts`).
- `src/server/realtime/hub.ts` - `createHub`: the SSE streams. `host/hostRoutes.ts`, `player/playerRoutes.ts` - the streams, the join link, the seat token (`requireSeat`).
- `src/server/decks/` - `loadEditions`, `buildDeck`, `deckRoutes`. `songs/` - `createDisabledSongs`, `createSongEdits`. `years/` - `assessYear`, `saveYear`, `createMusicBrainz`. `text/normalize.ts` - title and artist matching.
- `src/server/core/` - the shared server parts, imported through its `index.ts`: `createAppServer` (security headers, gzip, static files, `/healthz`, the Sentry tunnel), `initErrorTracking` (on only with `SENTRY_DSN`), `HttpError` and `parseWith`, `pwaManifest`, `getPort`, `requireEnv`, and the kv store (`KvStore`, `KvDocument`, `getAppStore`, nightly backups in `kv/maintenance.ts`). The Sentry browser files it serves are in `vendor/`.
- `src/server/music/` - `MusicBackend` (`musicPlayer.ts`): `createSpotifyMusic`, `createFakeMusic`; `createCoverLookup`; `musicRoutes`. `web/pageAssets.ts` - the built page.
- `src/shared/` - types and limits that both sides read: `game.ts` (view types, `VIEW_EVENT`, `UNDO_LIMIT`), `ranking.ts`, `years.ts`, `songs.ts`, `avatars.ts`.
- `src/frontend/app/app.ts` - picks the screen by address (`/admin` = host, else phone). `host/` (`HostScreen`, `host/game/`) and `phone/` (`PhoneScreen`, `gameScreen`, `watchStage`) hold no game rules, only what to show. `shared/` - `useViewStream`, `postAction`, `i18n.ts`. `ui/` - the design system.
- `src/simulation/` - random games through the HTTP API in Jest: `harness.ts` (`Sim`), `*Moves.ts`, `allInvariants.ts`, `leaks.ts`.
- `e2e/` - Playwright. `server.ts` - one app per test (tenant, in-memory store, `/__e2e/` seams). `support.ts` - the `Party` fixture. `partyTable.ts`, `table.ts` - game set-up helpers.

## Invariants

- Only the server changes the game. A screen sends a request (`postAction`) and shows the next view. Every change goes through `changeGame`; a change that throws (`refuse`) saves nothing.
- No view holds the current song before the reveal: not the title, artist, year, cover or Spotify id, and not the answer text. The decks, the discard pile and the seat tokens are in no view. Code: `views.ts`. Test: `simulation/leaks.ts` (`noSongBeforeReveal`) and the party specs.
- A phone view never holds `problem` (the music error): the host fixes it. The gap the active player selects is public on purpose: the table of every view shows it.
- A host click that names a turn (`turnId`) acts only on that turn. After the turn moved on, the click changes nothing (refused as `stale-turn`, or ignored). The undo has the same guard (`stale-undo`, by `depth`).
- Rules are pure: state in, state out. Time and random are injected (`now`, `random`), so tests and the simulator control them. Music and timers are effects around the rules.
- The game clock never moves by itself in a test. A test or the simulator ends a clock on purpose (`party.endClock()`, `clockMoves.ts`).
- The host API has no check: the game runs only at home. A phone acts only with its seat token.
- Test seams (`/__e2e/`) live in `e2e/server.ts`, never in `src/`.

## Cross-cutting

- **Game state and kv.** One kv document `game` (`createGameDocument`, `gameSchema`). Old saved games read with defaults, so a schema change must stay readable. Other documents: `decks`, `music`, `spotify-auth`, `years`, `songEdits`, `disabledSongs`. All live in `DATA_DIR/store.sqlite`. Keep the file name and the keys: a rename loses the saved data.
- **Views per role.** `hostView` for the TV, `playerView` for a phone, `{ removed: true }` for a removed seat. After each change `hub.publish` sends each stream its own view (event `view`). The browser side is `useViewStream`.
- **Clocks.** `settleClock` runs after every change and gives the step its clock (`gapPick`, `ask`, `title`, `thiefPick`, `autoNext`; the steal window has its own fields). `createClockTimer` arms one timer for the next deadline (`nextDeadline`) and applies `finishClocks` when it fires. Views carry `remainingMs`; a screen counts down on its own clock.
- **Undo.** `recordUndo` wraps a move and saves a snapshot of the game before it, with the cards the move drew. `undoLast` restores it. A move that changes nothing adds no step.
- **Settings.** `GameSettings` (times, answer mode, song start) live in the game document. `clockMs` and `timerMs` read them. The environment is read only in `config.ts`.
