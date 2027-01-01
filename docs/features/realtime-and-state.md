# Realtime and state

How the game is saved, how views reach the screens and the invariants: [../architecture.md](../architecture.md).

## What it does

- The whole game lives on the server. A reload of any screen, or a server restart, loses nothing. Every screen reconnects by itself.
- A phone that lost Wi-Fi keeps its player, cards and tokens and catches up when the network is back.
- A phone holds a stream only while its page is on the screen. It opens a new stream when the page shows again, and when the stream was silent for 10 s. A new stream starts with the view of now.
- The screen of the TV stays on in the Lobby, in a game, in a pause and on the end screen, full screen or not. It needs the same address as a phone (next point).
- The screen of a phone stays on while the player is in the Lobby, in a game or in a pause. It may sleep on the join form, on the end screen and after the host removed the player. This needs an `https` address (or `localhost` and `127.0.0.1`). Without it, or when the browser refuses, nothing shows and the game works the same.
- The TV marks an **Away player** ("nie odpowiada" in the player list of the game): a player whose phone has held no stream for a minute. The mark goes away when the phone opens a stream.
- A change of the Collections, the Speaker or a volume shows at once on every open TV and in the Host sheet. A slider that the host holds or has just moved stays where it is.
- Every byte a browser gets about the game goes through `views.ts`. What a view may hold: Invariants in [../architecture.md](../architecture.md). The typed answer is in no view before the reveal, the steal window and the TV view included.
- A saved game that fits this version of the app is read at every start, also in the middle of a Turn. A server restart, or an update that keeps the shape of the saved game, never resets it.
- A saved game that does not fit opens an empty lobby with default settings, and the players join again. A phone with a Player key of the lost game gets the join form. Only the game is reset: song edits, Switched-off songs, the picked Collections, the speaker, the volumes and the Spotify login stay.
- The log and the error tracker get the reason of a reset: the field names that do not fit, or the version. They never get a value from the saved game, because it holds Player keys, names and Songs.
- A store that cannot be read is an error, not a reset. Another document that does not fit is an error too: it is never replaced by an empty one.
- A server restart arms the clock timer again from the saved deadline.
- A field that this version adds with a default still fits: a game saved without the Selection of the Thief loads with none, also in the undo steps. A saved Selection between two Cards of the same year is dropped.

## Code

- `src/server/realtime/hub.ts` - the SSE hub (a `ping` event every 5 s, retry 2 s, `no-transform` so the gzip middleware sends each event at once) and the Away players.
- The TV stream also has a `song-file` event: what Song file the TV must play now ([music.md](music.md)).
- `src/frontend/shared/useViewStream.ts` - the browser side of a stream. `onLost` runs when the connection is gone for 10 s: the time counts from the error of the stream, or from its last event when there is no error.
- `src/frontend/shared/useScreenAwake.ts` - keeps the screen on (Screen Wake Lock API).
- `src/server/game/views.ts` - what each screen may see.
- `src/server/actionLog.ts` - the logs. Fields named like `token`, `playerKey`, `secret`, `password`, `code` or `key` are left out of the action log.

## Decisions and limits

- The server start saves the empty lobby, so the old game is gone from `store.sqlite` at once. Only a nightly backup from before the update still has it. How to change the shape of the saved game: [../code-names.md](../code-names.md#the-game).
- The Collections, the picked speaker and the volumes reach the TV through `GET /api/host/collections` and `GET /api/host/music`, not the SSE view. The Phone host reads them at `GET /api/player/phone-host/collections` and `GET /api/player/phone-host/music`. The view only says when to read them again: `hostDataVersions` has one value for the Collections and one for the music. They hold no data, only a stream id and a count.
- After each save of this data the server calls `hub.showHostDataChange`, and the TVs and the Phone host get a view with a new version. A new Spotify login, a Switched-off song and a Confirmed year count as a change too. A change of the Collections is also a change of the music, because the music status says if the picked Collections have Song files.
- Each new stream starts with new versions. So a page that lost its connection reads the current values when it is back.
- The page does not read the music status while its own change is on the way. It reads it after the change, so an old value never moves the slider back.
- Of the phones, only the Phone host gets `hostDataVersions`, in the lobby and in a game.
- Access: see Invariants in `../architecture.md`. The Phone host is the one Player key that may send host actions (the Host sheet, `host-controls.md`). Only its phone view has `phoneHost`, with what the Host sheet needs in the phase; other phones get null. In the lobby it is the settings, `hostDataVersions` and `introId`. In a game it is the turn id, the Undo, the Next, `canOmitSong`, the settings and `hostDataVersions`. On the results it is the Undo. The TV view has the choice in `settings.phoneHost`.
- Every phone view has `target` and `times` for the rules screen, and `answerMode` and `answerMs` for the Answer step. It does not have the other settings.
- The hub sends a `ping` event every 5 s (`PING_MS`): it keeps the connection open through proxies and tells the page that the stream is alive. It is an event with data and not a comment line: a browser gives the page no comment line and no event without data. `retry: 2000` is the reconnect delay of the browser. When a view is `undefined` (the player left the game), the hub ends that stream. The hub gets `now` in ms for the steal countdown in the views.
- `useViewStream` opens a new stream when no event came for two ping times (`SILENT_MS`). A phone that wakes up can hold a stream that is open, gets nothing and reports no error (seen on iOS Safari), and the browser's own retry does not see it. A new stream keeps the last view on the screen until its first view comes.
- A phone closes its stream when the page is hidden (`closeWhenHidden`), because a phone freezes a hidden page. Then no stream outlives a locked screen, and "no stream" tells the server that the player does not see the game. The TV keeps its stream when hidden: a browser tab that is cast to a TV counts as hidden.
- `useViewStream` also closes and opens the stream again after `REOPEN_MS` when the server refuses it (an error status): the browser closes a refused `EventSource` for good, so the hook calls `onRefused` first. A fresh join (a new stream address) clears the view of the previous one before it shows anything. `parseView` notes when each clock of a view arrived. `useCountdown` counts from that moment on the screen's own clock, so a wrong clock on the TV or the phone does not matter, and a screen that opens later shows the right second. No screen acts when a countdown reaches 0: the server ends the step and sends a new view.
- `useScreenAwake` asks when the player joins or the TV page opens, and each time the page shows again. A browser can also drop the lock of a page in view (low battery). The hook does not ask again then, so it cannot ask in a loop. A `Permissions-Policy` header with `screen-wake-lock=()` blocks the lock. The app sends no such header, and a reverse proxy must not add it.
- Away players live in the hub and not in the saved game: they are a fact of the streams. The hub counts a minute (`awayAfterMs`) from the moment the last stream of a phone player closes, and from the moment it sees a phone player with no stream (a join, a server restart). When the minute is over, the hub sends the TVs a view with `away` on that player (`TvPlayer`). A new stream of the phone stops the count, or takes the mark off at once. A Phoneless player is never an Away player. Phone views do not carry `away`.
- Limit: a phone that loses the network with its screen on cannot close its stream. The server then sees the stream as open until TCP gives up (about 15 minutes on Linux), so the mark comes that much later. The phone itself gets the game back by the 10 s rule.
