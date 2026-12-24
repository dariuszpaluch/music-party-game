# Host controls

The controls of the host on the TV page (`/admin`). How to run a party: [`../party.md`](../party.md).

## What it does

**Footer and music bar** (in the game)
- "Następny" has four states: `locked` (before the reveal), `counting` (auto-advance), `waiting` (a verdict is open), `ready`. The host can still press it while a verdict waits.
- "+1 żeton" and "Nie" work also while another host action still runs, for example when Spotify is slow. "Następny" waits until the server answers the Verdict, on the screen that sent it.
- When the server refuses a Verdict, the screen that sent it says why. The TV shows it in the footer until the next host action. The phone shows it on the open Verdict, or for 7 s when the game already shows another screen.
- In `counting` the button stays bright and can be pressed. A light fill grows from the left over the time of the Auto-advance, and the glow grows toward the end. The button shows no seconds: only a screen reader gets them, in the label. With reduced motion the fill changes once a second and the glow does not grow.
- "Pauza" stops the music, all clocks and the phones (a pause screen on each phone). "Następny" is refused while paused. Removing the last player pauses the speaker.
- In a pause a dark cover with "Pauza" lies over the TV: the header, the board and the player list, in every step and in the Reveal. Nothing under it takes a click or the keyboard focus. The bottom bar stays in view with "Wznów". The info and full screen buttons of the header stay above the cover. The rules, the settings window and the windows it opens also open above it.
- An open Verdict waits for "Wznów": the buttons are under the cover, and the phone of the Phone host shows the pause screen. The server still takes a Verdict in a pause, so a click sent just before the pause counts.
- "Powtórz turę" (Repeat turn): the active player gets a new song for free. The old song stays switched on. Only in the placing step and while the game runs.
- "Wyłącz piosenkę" (Omit song): the song is bad (wrong year, does not play). It is switched off for good and the player gets a new card for free. Only in the placing step.
- Full screen: a button in the header of the TV and of the phones. Where the browser has no Fullscreen API (iPhone Safari) there is no button.

**TV header** (in the game)
- Before the Reveal it shows the Round and the names of the Collections. The Reveal shows neither: the song part and the Player tab already say what happened.
- The marks "host gra za <name>", "Ostatnia runda" and "Dogrywka" show in every step when they apply, also in the Reveal.
- The logo and the buttons keep their place when the middle is empty.

**Settings window** ("Ustawienia", lobby and game)
- The title and the footer ("Gotowe" in the lobby, "Zamknij" in the game) are always in view. Only the part between them scrolls, with a visible scroll bar. The window is at most the screen height minus 48 px. The window on the phone of the Phone host does the same.
- A refused change and a music problem show above the footer buttons, so they are in view when they appear. The messages of the year check stay in "Lata piosenek", under its button.
- The same window in both. The target, the two volume sliders and the year check ("Lata piosenek") are lobby only, because the Collections and the target make the Deck.
- Game only: the speaker picker and volumes (no "Test", it would stop the song), "Zagraj od nowa" (Replay song: plays the song again from the Song start, also on a new speaker) and "Zakończ grę" (End game: asks first, pauses the speaker, back to the lobby; the score is lost).
- Language: a PL / EN switch in the window header, the same as on the phone. The choice is kept in this browser (localStorage `music-party-tv-lang`, Polish by default) and changes every TV screen at once. The phones keep their own language.
- A typed time is saved 400 ms after the last key or on blur. An invalid value goes back to the saved one. A time change applies from the next clock (`turn.md`).

**Phone host** ("Host na telefonie", lobby and game)
- A select in the settings window: "Nikt" or one player with a phone. "Nikt" is the default: the game works with the TV only. The host can change it at any time.
- The Phone host gives the Verdict on their phone, also in their own Turn (`turn.md`). The TV can still give it. The first Verdict counts; the other side sees it closed.
- Removing the Phone host sets "Nikt". The choice stays for the next game, as the other settings.
- Host sheet: only the Phone host's phone has a "Host" button in its header. It opens a sheet from the bottom with the TV's host actions: "Następny" (the same four states), "Pauza" / "Wznów", "Cofnij ruch", "Wyłącz piosenkę", "Powtórz turę" (these two only in the placing step and not paused), and the windows "Gracze" and "Ustawienia". Each action has the same rules and refusals as on the TV. The sheet closes after an action the server took; the game screen under it stays as for any player.
- The phone "Ustawienia" has only the Song start, the answer mode and the times. It has no "Host na telefonie": only the TV chooses the Phone host. It has no music, no Song list, no target and no End game either.

**Players window** ("Gracze"): remove a player (with a confirmation) or add a Phoneless player. It opens from the settings window, also in the lobby.

**Song start.** A turn song starts at 30 s by default ("Piosenka gra od", 0-90 s), not 0 s: many songs have a slow intro, and a fixed value is fairer than a random one (a random place can hit a fade-out). The test song and the Song list preview start at 0 s. There is no check against the song length (90 s is far under any song in the Collections).

## Design

Design notes:
- The board of the pause covers the two header buttons too. The app keeps them above the cover, because the host may want to explain the rules in a pause.
- "Pauza" and "Wyłącz piosenkę" are in the music bar, not in the right group.
- The Omit song button says "Wyłącz piosenkę", also where a board still says "Pomiń piosenkę": "Pomiń piosenkę" is the Skip of a player.
- The Host sheet has no volume buttons and no "+15 s", although board F11 shows them: the Phone host gets no music controls. "Host" sits next to the "me" bar, not inside it, because the bar is one button.
- The status says "tura: Kasia" (no possessive form of a name).
- The lobby settings window keeps the speaker in the side panel, not in the window.

## Code

- `src/frontend/tv/game/TvGame.tsx` (game screen, footer), `mainScreen.ts` (which main screen), `PauseCover.tsx` (the pause), `SongControls.tsx` (the music bar). `src/server/game/hostActions.ts` (pause, Repeat turn, Omit song), `removal.ts` (the removal of a player).
- `src/frontend/hostControls/` - the controls of both the TV and the Host sheet: `HostNextButton`, `UndoButton`, `PlayersDialog` and `SettingsDialog`. They take their texts and the sender from `useHostControls`, so none of them imports from a screen. `SettingsDialog` takes the parts that only the TV has through `tv`.
- `src/frontend/tv/TvSettingsDialog.tsx` gives `SettingsDialog` these parts (music, the choice of the Phone host, Players, the Song list, the target, the years, Replay song, End game).
- `src/frontend/phone/PhoneHostSheet.tsx` (the Host sheet) provides the texts of the phone and a sender with the Player key.

## Decisions and limits

- `POST /api/host/game/end-game` (End game) works on the end screen and in a running game (it pauses the speaker). In the lobby it is refused (`not-playing`).
- `POST /api/host/game/replay-song` plays the song from the Song start at the volume of its step. It is refused while paused.
- `POST /api/host/game/stop-auto-advance` ("Zatrzymaj") stops the Auto-advance of the reveal and records no undo step. A stale `turnId` or no running game is a no-op success, because the TV may show an old turn. A turn that is not revealed is refused.
- The part of `TvGame` under the pause cover is `inert`. When a pause from another screen starts while the focus is in that part, the focus moves to "Wznów". While a request runs, the pause button only gets `aria-disabled`, so it keeps the focus.
- `Modal` calls `onClose` only for its own `close` event, so Esc in a nested window closes only that window.
- A Verdict (`POST /api/host/game/verdict`), Omit song (`omit-song`) and other host clicks name their turn (`turnId`, a random id that each turn gets when it starts), so a late click cannot hit the next song (`../architecture.md`). `STALE_TURN` in `move.ts` says per Move kind if a stale click is refused (`stale-turn`) or ignored. Only "Następny" and "Zatrzymaj" are ignored. A Verdict is not ignored, because the player did not get the Token and the host must know it.
- A Verdict from one screen can still come after "Następny" from the other screen. Then it does not count and the host sees "Ta tura już minęła". "Cofnij ruch" takes "Następny" back and opens the Verdict again. A Verdict that comes after an Undo of the Answer does not count either (`not-revealed`). Limit: when this "Następny" ends the game, the end screen shows no message.
- The Auto-advance cannot take the Token away: its clock starts only after the Verdict is saved.
- A Verdict has its own "in flight" and problem state (`judging` in `TvGame` and `PhoneGame`), so it does not wait for another host action, and an older action that ends later does not reset it.
- The server saves a Verdict with `changeWithoutCard`: a Verdict draws no Card, so it does not wait for a Card that still loads, and a Spotify failure does not refuse it. "Następny" can wait for that Card, and a Verdict sent after it still counts.
- The Phone host sends a host action with the Player key, past `HOST_KEY`. The Moves that the Phone host may send are the list `PHONE_HOST_MOVES` (`src/shared/moves.ts`); a new Move is not open. `createHostActionRoutes` (`hostActionRoutes.ts`) mounts each open action twice: at `/api/host<path>` (host key) and at `/api/player/phone-host<path>` (Player key). Only these are open: `game/next`, `game/pause`, `game/resume`, `game/undo`, `game/omit-song`, `game/repeat-turn`, `game/verdict`, `game/settings`, `POST players` and `DELETE players/:id`. Every other path under `/api/player/phone-host` is 404. The phone route calls `requirePhoneHost` before it reads the body and again inside the change, so every request reads the current `settings.phoneHost`, and a change of the choice or a removal takes the right away at once. Any other key gets `not-phone-host`. The work after a change (the switched-off songs of Omit song and its Undo) runs for both routes.
- `game/settings` from the phone refuses a body with `phoneHost` (400): a Player key must never give the host right to another player.
- `POST /api/host/game/start` refuses a second click (`already-started`) while the first still loads its cards. The route sets its `starting` flag before its first `await`, so two fast clicks cannot both pass.
- End game uses `endGame` of the game runtime, which does not wait for the deck loader, so it works while Spotify is down. The speaker pauses after the change, as for every game that stops (`musicEffect.ts`). With no Turn left, a failed pause is not shown.
- Removing the active player (`removePlayer`) drops the card, starts the next player's turn at once with a new card and ends a pause. When nobody is left, the turn stays revealed with outcome `ended`, with no clock, until the host adds a player. An empty deck or a new round with someone at the target ends the game: the removal uses the same `startNextTurn` as "Następny". The removal itself changes only the Turn order and gives back the Tokens of a Steal that will not be played. Removing another player can end the Steal window (`steal.md`).
- `Modal` opens the dialog only when it is not open yet: Strict Mode runs the effect twice, and `showModal` on an open dialog throws.
- `TimeField` (settings dialog) saves a valid time 400 ms after the last key, and at once when the field or the dialog closes, so closing right after typing loses nothing. An invalid value goes back to the saved one on blur. `useSlider` sends a volume 300 ms after the last move and at once on release, so a reload right after the move loses nothing.
- The lobby settings window has only the volumes: the speaker picker is in the lobby side panel, next to Spotify. The game window has the picker too. A picked speaker that Spotify no longer lists stays in the picker, so the host sees what is wrong. In the lobby panel the first option names the list, so the label is for screen readers only. "Zakończ grę" in the settings closes the dialog with the screen (End game replaces it with the lobby); a refusal shows in the settings.
- The TV texts come from `useTvText` (`tv/tvLang.ts`): `TvGate` provides the language to every TV screen through a React context, so no screen passes it down. The shared host controls take their texts from `HostControlsContext`: the language of the TV on the TV, the language of the phone in the Host sheet. The TV keeps its language under its own storage key, so a phone and the TV in one browser do not change each other.
- "Pauza" freezes the Clock and the Steal window through `deadline.ts` (`setPaused`). The resume ends a Steal window that nobody can steal in any more (`steal.md`). While the Thief selects, the Steal window is already frozen, and the resume keeps it frozen.
- "Pauza" asks nothing: it must be fast when the doorbell rings, and "Wznów" undoes it. Every step before the reveal plays the Quiet volume, as the speaker does (`createSpeaker`); `SongControls` follows the same rule.
- `TvGate` shows `TvScreen` when `GET /api/host/session` fails: the screen retries on its own and shows its own "connecting" state. `LobbyPanel` mounts after the first view, because the target slider keeps the value it starts with.
- `SongControls` ticks the song time inside itself, not in the game screen: a render every second would redraw the whole TV.
- The song time keeps a fixed room for "10:00 / 10:00" with digits of one width, so the buttons of the music bar do not move while it counts or when the song length comes. On a laptop the text buttons of the bar are narrower, to give this room back.
- `TvGame` draws `TradeNotice` after the main screen, with the same `z-index` as the reveal show: the notice is then over the show, but under the rules and the intro. In a pause this part of the screen is a stacking context of its own (`isolation`), so the notice and the show stay under the pause cover.
- `TradeNotice` does not announce a trade that was there when the screen opened. A trade that is undone takes its id back (or clears it): the notice hides, and the next trade is new again. The effect depends on the id only, because every view brings a new `trade` object for the same trade.
- The show of a reveal plays once per turn (`shownTurnId`). A screen that opens on a reveal that is already there (a reload) skips it.
- `RevealAnimation` keeps `onDone` in a ref (`latestOnDone`): the TV renders at each new view with a new callback, and its `setTimeout` must not be armed anew (a Jest test covers it). Its verdict sign sits outside the shaking wrapper, so it stays lit when the card drops and turns grey.
- The reveal summary asks the host only for an answer the app did not accept (spoken, empty, wrong, no time). In a steal summary the thief comes first: the others only lost a token. A stolen card does not fall off the timeline: the timeline of the thief shows it flying in.
- `useFlip` stores the places again in a `ResizeObserver`, because the layout can change without a render (fonts load, a scrollbar comes, the window resizes), and the next render would slide the elements in from their old places. It skips this while a slide runs: the place saved at its start is already its end. It cancels running moves before it measures, because a move would shift the measured place. The TV Timeline scrolls with a transform for 0.7 s, so a new view can come in the middle of it. `useFlip` compares the places in the grid (`data-flip-frame`), not on the screen, so the scroll itself slides no Card. It also stores the places after a scroll of the host and after the scroll of the grid: else the next render would slide the Cards the way the Timeline scrolled.
- `UndoButton` hides its question when the stack is cleared under it (a join or a removal), so the next move is not asked about. The undo carries `move` and `depth`: when a phone or a clock made another move meanwhile, the server refuses.
- Limit: `useSongTime` counts the song position on the TV, because the server does not know it. A reload of the TV counts again from the Song start. Upgrade when the server reports the position of the speaker.
