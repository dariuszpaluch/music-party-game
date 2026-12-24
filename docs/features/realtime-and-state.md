# Realtime and state

How the game is saved, how views reach the screens and the invariants: [../architecture.md](../architecture.md).

## What it does

- The whole game lives on the server. A reload of any screen, or a server restart, loses nothing. Every screen reconnects by itself.
- A phone that lost Wi-Fi keeps its player, cards and tokens and catches up when the network is back.
- A phone holds a stream only while its page is on the screen. It opens a new stream when the page shows again, and when the stream was silent for 10 s. A new stream starts with the view of now.
- The screen of a phone stays on while the player is in the Lobby, in a game or in a pause. It may sleep on the join form, on the end screen and after the host removed the player. This needs an `https` address (or `localhost`). Without it, or when the browser refuses, nothing shows and the game works the same.
- The TV marks an **Away player** ("nie odpowiada" in the player list of the game): a player whose phone has held no stream for a minute. The mark goes away when the phone opens a stream.
- Every byte a browser gets about the game goes through `views.ts`. What a view may hold: Invariants in [../architecture.md](../architecture.md). The typed answer is in no view before the reveal, the steal window and the TV view included.
- Old saved games read with defaults: missing settings, clocks, the Selection of a thief (none), avatars (a player with no avatar or an unknown one gets a free one, and the undo steps are cleared), new player colours, old answer `correct` flag (`true` = verdict `given`, `false` = `none`).
- Old field names and shapes go through the old-data reader (`SAVED_RENAMES` in `savedData.ts`): one step per change, also in the undo steps. A `to` with a dot moves a field into an object next to it: step 11 of `game` moves the Steal window fields of a Turn into `stealWindow`. A game saved with only some of these fields reads the missing ones with their old defaults (`endsAt` and `leftMs` null, `ms` the default Steal time). A `to` with more than one dot is refused.
- A server restart arms the clock timer again from the saved deadline. A game saved before clocks gets its clock at the first change.

## Code

- `src/server/realtime/hub.ts` - the SSE hub (a `ping` event every 5 s, retry 2 s, `no-transform` so the gzip middleware sends each event at once) and the Away players.
- `src/frontend/shared/useViewStream.ts` - the browser side of a stream.
- `src/frontend/shared/useScreenAwake.ts` - keeps the screen on (Screen Wake Lock API).
- `src/server/game/views.ts` - what each screen may see.
- `src/server/actionLog.ts` - the logs. Fields named like `token`, `playerKey`, `secret`, `password`, `code` or `key` are left out of the action log.

## Decisions and limits

- Picked speaker and volume reach the TV through `GET /api/host/music`, not the SSE view.
- Access: see Invariants in `../architecture.md`. The Phone host is the one Player key that may send host actions (the Host sheet, `host-controls.md`). Only its phone view has `phoneHost`: the turn id, the Undo, the Next and the settings that the Host sheet needs; other phones get null. The TV view has the choice in `settings.phoneHost`.
- Every phone view has `target` and `times` for the rules screen, and `answerMode` and `answerMs` for the Answer step. It does not have the other settings.
- The hub sends a `ping` event every 5 s (`PING_MS`): it keeps the connection open through proxies and tells the page that the stream is alive. It is an event with data and not a comment line: a browser gives the page no comment line and no event without data. `retry: 2000` is the reconnect delay of the browser. When a view is `undefined` (the player left the game), the hub ends that stream. The hub gets `now` in ms for the steal countdown in the views.
- `useViewStream` opens a new stream when no event came for two ping times (`SILENT_MS`). A phone that wakes up can hold a stream that is open, gets nothing and reports no error (seen on iOS Safari), and the browser's own retry does not see it. A new stream keeps the last view on the screen until its first view comes.
- A phone closes its stream when the page is hidden (`closeWhenHidden`), because a phone freezes a hidden page. Then no stream outlives a locked screen, and "no stream" tells the server that the player does not see the game. The TV keeps its stream when hidden: a browser tab that is cast to a TV counts as hidden.
- `useViewStream` also closes and opens the stream again after `REOPEN_MS` when the server refuses it (an error status): the browser closes a refused `EventSource` for good, so the hook calls `onRefused` first. A fresh join (a new stream address) clears the view of the previous one before it shows anything. `parseView` notes when each clock of a view arrived. `useCountdown` counts from that moment on the screen's own clock, so a wrong clock on the TV or the phone does not matter, and a screen that opens later shows the right second. No screen acts when a countdown reaches 0: the server ends the step and sends a new view.
- `useScreenAwake` asks when the player joins and each time the page shows again. A browser can also drop the lock of a page in view (low battery). The hook does not ask again then, so it cannot ask in a loop. A `Permissions-Policy` header with `screen-wake-lock=()` blocks the lock. The app sends no such header, and a reverse proxy must not add it.
- Away players live in the hub and not in the saved game: they are a fact of the streams. The hub counts a minute (`awayAfterMs`) from the moment the last stream of a phone player closes, and from the moment it sees a phone player with no stream (a join, a server restart). When the minute is over, the hub sends the TVs a view with `away` on that player (`TvPlayer`). A new stream of the phone stops the count, or takes the mark off at once. A Phoneless player is never an Away player. Phone views do not carry `away`.
- Limit: a phone that loses the network with its screen on cannot close its stream. The server then sees the stream as open until TCP gives up (about 15 minutes on Linux), so the mark comes that much later. The phone itself gets the game back by the 10 s rule.
