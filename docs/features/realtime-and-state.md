# Realtime and state

How the game is saved, how views reach the screens and the invariants: [../architecture.md](../architecture.md).

## What it does

- The whole game lives on the server. A reload of any screen, or a server restart, loses nothing. Every screen reconnects by itself.
- A phone that lost Wi-Fi keeps its player, cards and tokens and catches up when the network is back.
- Every byte a browser gets about the game goes through `views.ts`. What a view may hold: Invariants in [../architecture.md](../architecture.md). The typed answer is in no view before the reveal, the steal window and the TV view included.
- Old saved games read with defaults: missing settings, clocks, avatars (a free one is given and the undo steps are cleared), new player colours, old avatar names (mapped by `OLD_AVATAR_IDS` to `avatar-1` ... `avatar-12`), old answer `correct` flag (`true` = verdict `given`, `false` = `none`).
- Old field names and shapes go through the old-data reader (`SAVED_RENAMES` in `savedData.ts`): one step per change, also in the undo steps. A `to` with a dot moves a field into an object next to it: step 11 of `game` moves the Steal window fields of a Turn into `stealWindow`. A game saved with only some of these fields reads the missing ones with their old defaults (`endsAt` and `leftMs` null, `ms` the default Steal time). A `to` with more than one dot is refused.
- A server restart arms the clock timer again from the saved deadline. A game saved before clocks gets its clock at the first change.

## Code

- `src/server/realtime/hub.ts` - the SSE hub (heartbeat 25 s, retry 2 s, `no-transform` so the gzip middleware sends each event at once).
- `src/server/game/views.ts` - what each screen may see.
- `src/server/actionLog.ts` - the logs. The format is in the app `README.md` ("Logs"). Fields named like `token`, `playerKey`, `secret`, `password`, `code` or `key` are left out of the action log.

## Decisions and limits

- Picked speaker and volume reach the TV through `GET /api/host/music`, not the SSE view.
- Access: see Invariants in `../architecture.md`. The Phone host is the one Player key that may send host actions (the Host sheet, `host-controls.md`). Only its phone view has `phoneHost`: the turn id, the Undo, the Next and the settings that the Host sheet needs; other phones get null. The TV view has the choice in `settings.phoneHost`.
- The hub sends a comment line every 25 s: it keeps the connection open through proxies and lets the browser notice a dead one. `retry: 2000` is the reconnect delay of the browser. When a view is `undefined` (the player left the game), the hub ends that stream. The hub gets `now` in ms for the steal countdown in the views.
- `useViewStream` closes and opens the stream again after `REOPEN_MS` when the server refuses it (an error status): the browser reconnects a dropped network itself, but closes a refused `EventSource` for good, so the hook calls `onRefused` first. A new stream (a fresh join) clears the view of the previous one before it shows anything. `useCountdown` counts from the moment the view arrived on the screen's own clock, so a wrong clock on the TV or the phone does not matter.
