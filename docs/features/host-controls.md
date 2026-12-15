# Host controls

The host screen (`/admin`, on the TV). How to run a party: [`../party.md`](../party.md).

## What it does

**Footer and music bar** (in the game)
- Music bar: a record (turns while music plays), "Gra teraz" or "Pauza", and a status ("tura: Kasia · 0:42", "odsłona · 1:05"). Volume down and up (steps of 10, 0-100), "Pauza" / "Wznów", "+15 s", "Powtórz turę" (round arrow icon), "Pomiń piosenkę" (sub-line "wyłączy ją na stałe").
- Right group: "Cofnij ruch", "Ustawienia", "Następny".
- "Następny" is a `NextButton` with states: `locked` (before the reveal), `counting` (auto-advance, fill and "za N s"), `waiting` ("czeka na decyzję" while a verdict is open), `ready`. The host can still press it while a verdict waits. A pause icon next to it stops the auto-advance.
- "Pauza" stops the music, all clocks and the phones (a banner on the phones). "Następny" is refused while paused. Removing the last player pauses the speaker.
- "Powtórz turę": the active player gets a new song for free. The old song stays enabled. Only while the player guesses and the game runs.
- "Pomiń piosenkę": the song is bad (wrong year, does not play). It is disabled for good (kv key `disabledSongs`) and the player gets a new card for free. Only while the player guesses.
- "+15 s": seeks forward. Spotify seeks only to an absolute position, so the adapter reads `GET /me/player` first, then `PUT /me/player/seek`. It stops 1 s before the end. 204 from the state call (nothing plays) is `speaker-offline`.
- "Ciszej" / "Głośniej" change the maximum volume, which is silent while players guess. The header slider is the same value.
- Song time: the server does not report the position. The TV counts it from the song start (`useSongTime`); a TV reload restarts it at 0:00, and an undo that replays the song does not reset it. The length comes from Spotify (`duration_ms`, asked after a play); with no length only the position shows.
- Header: logo, chips, "Zasady" (info icon), full screen toggle, volume. The full screen button is the last one. It shows only where the browser can do it (no `webkit` prefix support).

**Settings window** ("Ustawienia", lobby and game)
- Same window in both. Both: answer mode ("Tytuł na telefonie": Wpisywany / Na głos), "Czasy" (the 6 clocks), "Piosenka gra od" (0-90 s, step 5, default 30), "Gracze" (opens the players window), "Lista piosenek".
- Lobby only: "Cel: liczba kart", the two volume sliders, the year check ("Lata ze Spotify"). Decks and target stay in the lobby because they make the deck.
- Game only: the speaker picker and volumes (no "Test", it would stop the song), "Zagraj od nowa" (plays the song again from the start second, also on a new speaker) and "Zakończ grę" (asks first, pauses the speaker, back to the lobby; the score is lost).
- A typed time is saved 400 ms after the last key or on blur. An invalid value goes back to the saved one.
- A time change applies from the next clock. See `turn.md`.

**Players window** ("Gracze"): remove a player (with a confirmation) or add one without a phone. It opens from the settings window, also in the lobby.

**Song start.** A turn song starts at 30 s by default, not 0 s: many songs have a slow intro, and a fixed value is fairer than a random one (a random place can hit a fade-out). The test track and the song list preview start at 0 s. There is no check against the song length (90 s is far under any song in the decks). The TV song time counts from the start second.

## Design

Boards: `UI-SongControls`, `DS-SongControls`, `UI-NextButton`, `DS-NextButton`, `Host-Settings`, `Host-Settings-Lobby`, `Host-Players`, `Main`.

Differences from the canvas:
- "Powtórz turę" and "Wstrzymaj automatyczne przejście" are icon buttons (the canvas bar has neither).
- "Pauza" and "Pomiń piosenkę" are in the music bar, not in the right group.
- The status says "tura: Kasia" (no possessive form of a name).
- The header volume slider is always yellow. It is compact (one row; a stacked slider made the header 4 px taller and caused a scrollbar).
- The lobby settings window keeps the speaker in the side panel, not in the window.
- Below 1360 px the bar and footer get tighter gaps so the footer stays on one row at 1280 px. The footer fits 1440x810, 1920x1080 and 1280x720.
- The game screen fills the whole TV width. The lobby keeps 1440 px at most.

## Code

- `src/frontend/host/HostScreen.tsx` - lobby and game switch. `host/game/HostGame.tsx` - game screen and footer. `host/game/SongControls.tsx` - the music bar. `host/SettingsDialog.tsx`, `PlayersDialog.tsx`, `ConfirmDialog.tsx`, `Modal.tsx`, `UndoButton.tsx`.
- `src/server/game/hostActions.ts` - `setPaused`, `repeatTurn`, `disableSong`, `removePlayer`. `src/server/game/gameRoutes.ts` - host routes: `pause`, `resume`, `repeat-turn`, `disable-song`, `seek`, `replay`, `retry`, `settings`, `target`, `restart`, `stop-auto-next`, `answer`, `undo`.
- `src/server/game/settings.ts` - settings. `src/frontend/shared/songTime.ts` - TV song time.

## Decisions and limits

- `POST /api/host/game/restart` also ends a running game (it pauses the speaker first). In the lobby it is refused (`not-playing`).
- `POST /api/host/game/replay` plays the song from the start at the volume of its step. It is refused while paused.
- `Modal` calls `onClose` only for its own `close` event, so Esc in a nested window closes only that window.
- A verdict, "Pomiń piosenkę" and other host clicks name their turn (`turnId`, a hash of the Spotify id), so a late click cannot hit the next song (`stale-turn`).
- The host screen has no access check (see `lobby-and-join.md`).

## Tests

- Jest: `server/game/hostActions.test.ts`, `gameRoutes.test.ts`, `settings.test.ts`, `frontend/host/game/SongControls.test.tsx`, `ConfirmDialog.test.tsx`, `Modal.test.tsx`, `frontend/ui/NextButton.test.tsx`, `frontend/shared/songTime.test.ts`.
- e2e: `hostControls.spec.ts`, `songControls.spec.ts`, `settings.spec.ts`, `autoAdvance.spec.ts`.
