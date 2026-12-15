# Realtime and state

## What it does

- The whole game lives on the server. A reload of any screen, or a restart of the server, loses nothing. Every screen reconnects by itself.
- Each open screen has one Server-Sent Events stream. After every change each stream gets a fresh view of its own (event `view`). The TV gets the host view. A phone gets its own player view (the game plus its seat).
- A phone that lost Wi-Fi keeps its seat, cards and tokens and catches up when the network is back.
- A removed player's stream ends with `{ removed: true }`.

## What each screen may see

Every byte a browser gets about the game goes through `src/server/game/views.ts`:
- Never the deck, the discard pile, the seat tokens, or the Spotify id.
- The current song (title, artist, year, cover) is in no view before the reveal. This includes the steal window view, the host view and the answer typed by the active player.
- The answer text is in no view before the reveal. Phones get no Spotify or music problem data. The host gets `problem`.
- Cards on timelines (also a start card and a traded card) are face up, so their data is public.
- A clock or a steal window view carries `remainingMs` (the time left when the view was made). The screen counts down from its own clock, so a wrong clock on a screen does not matter.

## Saved game

- One kv document `game` (`GameState`), changed only through pure functions in `src/server/game/` and saved after every change (`createChangeGame` in `gameStore.ts`). A change that throws saves nothing.
- Other kv keys (see the feature docs): `decks`, `music`, `spotify-auth`, `years`, `songEdits`, `disabledSongs`. The app uses its own kv store from `@home/core`. No Gist and no own JSON files.
- Old saved games read with defaults (`gameSchema` in `state.ts`): missing settings, timers, avatars (a free one is given and the undo steps are cleared), new player colours, old answer `correct` flag (`true` = verdict `given`, `false` = `none`).
- A server restart arms the clock timer again from the saved deadline. A game saved before clocks gets its clock at the first change.
- The removed seats (`game.removed`) stay until the game document is replaced.
- Rules are pure: state in, state out, with random and time injected. Music and timers are effects around them (`turnEffects.ts`, `clockTimer.ts`).

## Logs

The log and its format are in the app `README.md` ("Logs"). Code: `src/server/actionLog.ts` (one line per action request: who, route, body, status, refusal code, time; fields named like `token`, `secret`, `password` or `code` are left out), `src/server/game/gameLog.ts` (what a game change did), `src/frontend/app/clickLog.ts` and `src/dev.ts` (dev only: page clicks to `POST /api/dev/click`, and the dev server writes `dev-logs/dev.log`).

## Design

No canvas boards. The TV host screen is `/admin` and the phone is `/` (`src/frontend/app/app.ts` picks the screen by address).

## Code

- `src/server/game/state.ts` - `GameState` and its schema. `gameStore.ts` - the document and `createChangeGame`.
- `src/server/realtime/hub.ts` - the SSE hub (heartbeat 25 s, retry 2 s, `no-transform` so the gzip middleware sends each event at once).
- `src/server/game/views.ts` - views. `src/shared/game.ts` - view types.
- `src/frontend/shared/useViewStream.ts` - the browser side of the stream.
- `src/server/app.ts` - `createApp`: wiring, `changeGame` (settles the clock after each change), the options for tests (`now`, `random`, `stealMs`, `clockMs`, `covers`, `music`, `musicBrainz`, `log`).

## Decisions and limits

- Picked speaker and volume reach the host screen through `GET /api/host/music`, not the SSE view.
- A simulated Wi-Fi loss in e2e cuts the streams on the server and sets the browser offline. A real loss can also leave a half-open connection that the browser notices only after a timeout.
- Access: the host API has no check (see `lobby-and-join.md`). A phone acts with its seat token.

## Tests

- Jest: `server/game/views.test.ts`, `server/game/state.test.ts`, `server/app.test.ts`, `server/actionLog.test.ts`, `server/game/gameLog.test.ts`, `simulation/leaks.test.ts`.
- e2e: `party.spec.ts` (Wi-Fi loss and reload), `party-steal.spec.ts` (TV reload). Both record every `view` event and JSON answer, and fail when a song shows before its reveal.
