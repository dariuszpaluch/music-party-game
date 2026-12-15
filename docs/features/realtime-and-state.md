# Realtime and state

How the game is saved, how views reach the screens and the invariants: [../architecture.md](../architecture.md).

## What it does

- The whole game lives on the server. A reload of any screen, or a restart of the server, loses nothing. Every screen reconnects by itself.
- A phone that lost Wi-Fi keeps its seat, cards and tokens and catches up when the network is back.
- Every byte a browser gets about the game goes through `views.ts`. Never the deck, the discard pile, the seat tokens, or the Spotify id. The current song and the typed answer are in no view before the reveal (steal window and host view included). Phones get no music problem data.
- Old saved games read with defaults: missing settings, timers, avatars (a free one is given and the undo steps are cleared), new player colours, old answer `correct` flag (`true` = verdict `given`, `false` = `none`).
- A server restart arms the clock timer again from the saved deadline. A game saved before clocks gets its clock at the first change.

## Design

No canvas boards.

## Code

- `src/server/realtime/hub.ts` - the SSE hub (heartbeat 25 s, retry 2 s, `no-transform` so the gzip middleware sends each event at once).
- `src/server/game/views.ts` - what each screen may see.
- `src/server/actionLog.ts`, `gameLog.ts` - logs. The format is in the app `README.md` ("Logs"). Fields named like `token`, `secret`, `password` or `code` are left out of the action log.

## Decisions and limits

- Picked speaker and volume reach the host screen through `GET /api/host/music`, not the SSE view.
- Access: the host API has no check (see `lobby-and-join.md`). A phone acts with its seat token.
