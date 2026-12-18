# Host controls

The host screen (`/admin`, on the TV). How to run a party: [`../party.md`](../party.md).

## What it does

**Footer and music bar** (in the game)
- "Następny" has four states: `locked` (before the reveal), `counting` (auto-advance), `waiting` (a verdict is open), `ready`. The host can still press it while a verdict waits.
- "Pauza" stops the music, all clocks and the phones (a banner on the phones). "Następny" is refused while paused. Removing the last player pauses the speaker.
- "Powtórz turę": the active player gets a new song for free. The old song stays enabled. Only while the player guesses and the game runs.
- "Pomiń piosenkę": the song is bad (wrong year, does not play). It is disabled for good and the player gets a new card for free. Only while the player guesses.
- Full screen: a button in the header of the TV and of the phones. Where the browser has no Fullscreen API (iPhone Safari) there is no button.

**Settings window** ("Ustawienia", lobby and game)
- The same window in both. The target, the two volume sliders and the year check ("Lata ze Spotify") are lobby only, because decks and target make the deck.
- Game only: the speaker picker and volumes (no "Test", it would stop the song), "Zagraj od nowa" (plays the song again from the start second, also on a new speaker) and "Zakończ grę" (asks first, pauses the speaker, back to the lobby; the score is lost).
- A typed time is saved 400 ms after the last key or on blur. An invalid value goes back to the saved one. A time change applies from the next clock (`turn.md`).

**Players window** ("Gracze"): remove a player (with a confirmation) or add one without a phone. It opens from the settings window, also in the lobby.

**Song start.** A turn song starts at 30 s by default ("Piosenka gra od", 0-90 s), not 0 s: many songs have a slow intro, and a fixed value is fairer than a random one (a random place can hit a fade-out). The test track and the song list preview start at 0 s. There is no check against the song length (90 s is far under any song in the decks).

## Design

Design notes:
- "Pauza" and "Pomiń piosenkę" are in the music bar, not in the right group.
- The status says "tura: Kasia" (no possessive form of a name).
- The lobby settings window keeps the speaker in the side panel, not in the window.

## Code

- `src/frontend/host/game/HostGame.tsx` (game screen, footer), `SongControls.tsx` (the music bar). `src/server/game/hostActions.ts`.

## Decisions and limits

- `POST /api/host/game/restart` also ends a running game (it pauses the speaker first). In the lobby it is refused (`not-playing`).
- `POST /api/host/game/replay` plays the song from the start at the volume of its step. It is refused while paused.
- `Modal` calls `onClose` only for its own `close` event, so Esc in a nested window closes only that window.
- A verdict, "Pomiń piosenkę" and other host clicks name their turn (`turnId`, a random id that each turn gets when it starts), so a late click cannot hit the next song (`../architecture.md`).
- `POST /api/host/game/start` refuses a second click (`already-started`) while the first still loads its cards.
- "Zakończ grę" and the restart use `endGameChange`, which does not wait for the deck loader, so they work while Spotify is down. The restart pauses the speaker before the change, because the pause needs a turn and the lobby has none.
- Removing the active player (`removePlayer`) discards the card, starts the next player's turn at once with a new card and ends a pause. When nobody is left, the turn stays revealed with outcome `ended`, with no clock, until the host adds a player. An empty deck or a new round with someone at the target ends the game, as "Następny" does.