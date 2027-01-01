# Host controls

The controls of the host on the TV page (`/admin`). How to run a party: [`../party.md`](../party.md).

## What it does

**What is possible now** (the TV and the Host sheet)
- When an action is blocked for a moment, its button is locked and stays in its place. When an action makes no sense in this step of the Turn, its button is not there. Two buttons stay in every step: "Następny" is locked before the Reveal, and "Cofnij ruch" is locked with nothing to take back.
- A Pause blocks "Spróbuj ponownie", "Następny", "Cofnij ruch", "Pomiń i wyłącz piosenkę", "+15 s", "Zagraj od nowa" and what the host plays for a Phoneless player. These still work: "Wznów", the stop of the Auto-advance, the settings, "Zakończ grę" and the Players window.
- With no Card left to draw, "Pomiń i wyłącz piosenkę" is locked. With nobody left to play, "Spróbuj ponownie", "Zagraj od nowa" and "+15 s" are locked. "Następny" is locked too, but not when no Card is left to draw: it ends the game then.
- A refusal is still possible when the game changed just before the click, or when Spotify fails. Then the screen shows the reason.

**Footer and music bar** (in the game)
- "Następny" has four states: `locked` (before the reveal), `counting` (auto-advance), `waiting` (a verdict is open), `ready`. The host can still press it while a verdict waits.
- "+1 żeton" and "Nie" work also while another host action still runs, for example when Spotify is slow. "Następny" waits until the server answers the Verdict, on the screen that sent it.
- When the server refuses a Verdict, the screen that sent it says why. The TV shows it in the footer until the next host action. The phone shows it on the open Verdict, or for 7 s when the game already shows another screen. With the Host sheet open, these 7 s are in a window above the sheet.
- In `counting` the button stays bright and can be pressed. A light fill grows from the left over the time of the Auto-advance, and the glow grows toward the end. The button shows no seconds: only a screen reader gets them, in the label. With reduced motion the fill changes once a second and the glow does not grow.
- "Pauza" stops the music, all clocks and the phones (a pause screen on each phone). "Następny" is refused while paused. Removing the last player pauses the speaker.
- In a pause a dark cover with "Pauza" lies over the TV: the header, the board and the player list, in every step and in the Reveal. Nothing under it takes a click or the keyboard focus. The bottom bar stays in view with "Wznów". The info and full screen buttons of the header stay above the cover. The rules, the settings window and the windows it opens also open above it.
- An open Verdict waits for "Wznów": the buttons are under the cover, and the phone of the Phone host shows the pause screen. The server still takes a Verdict in a pause, so a click sent just before the pause counts.
- "Pomiń i wyłącz piosenkę" (Omit song): the song is bad (wrong year, does not play). It works in every step of the Turn, also after the reveal. The song is switched off for good, and the same player starts the Turn again with a new Card, for free. All effects of the song are taken back: the Card on a Timeline, the Token from the Verdict and the Tokens paid for a Steal (`takeBackSong.ts`). A Trade and an earlier Skip stay.
- Full screen: a button in the header of the TV and of the phones. In full screen the TV button changes only its icon, with no highlight. Where the browser has no Fullscreen API (iPhone Safari) there is no button.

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
- A typed time is saved 400 ms after the last key or on blur. A moved slider is saved 300 ms after the last move or on release. A change that still waits is saved at once when the window closes. An invalid time is not saved: it goes back to the saved one. A time change applies from the next clock (`turn.md`).

**Phone host** ("Host na telefonie", lobby and game)
- A select in the settings window: "Nikt" or one player with a phone. "Nikt" is the default: the game works with the TV only. The host can change it at any time.
- The Phone host gives the Verdict on their phone, also in their own Turn (`turn.md`). The TV can still give it. The first Verdict counts; the other side sees it closed. A "+1 żeton" can still replace a "Nie" (`turn.md`).
- Removing the Phone host sets "Nikt". The choice stays for the next game, as the other settings.
- Host sheet: only the Phone host's phone has a "Host" button, in the lobby, in the game and on the results. It opens a sheet from the bottom. What the sheet has depends on the phase.
- Lobby: the windows "Gracze" and "Ustawienia".
- Game: the TV's host actions: "Następny" (the same four states), "Pauza" / "Wznów", "Cofnij ruch", "Pomiń i wyłącz piosenkę", after a reveal with no token "Zalicz tytuł i wykonawcę · +1 żeton" (`turn.md`), and the windows "Gracze" and "Ustawienia". The sheet closes after an action the server took; the game screen under it stays as for any player.
- Results: "Cofnij ruch" (back to the last Turn) and "Zakończ grę", which asks first.
- When an Answer needs a Verdict while the sheet is open, the Verdict opens in a window above the sheet and above "Gracze" and "Ustawienia". It goes away after the Verdict from any screen, when the Turn is over, and in a Pause. The sheet and its window stay as they were, also a value that the host was typing.
- The host can close this window with "Zamknij" or the back gesture. The Verdict then waits on the game screen under the sheet. It also stays there when the host opens the sheet over an open Verdict: "Następny" and "Pomiń i wyłącz piosenkę" must work while a Verdict waits.
- Each action has the same rules and refusals as on the TV.
- The sheet opens by itself only 5 s after the end of a game, so the Phone host sees their own result first. It does not when the host opened it before. After "Zakończ grę" from this phone it stays open and shows the lobby. Every other change of the phase closes it. After a reload, or for a new Phone host, only the button is there.
- The phone "Ustawienia" has the Song start, the answer mode and the times, and in a game also "Zakończ grę". It has no "Host na telefonie": only the TV chooses the Phone host. It has no music, no Song list and no target either.

**Players window** ("Gracze"): remove a player (with a confirmation) or add a Phoneless player. It opens from the settings window, also in the lobby.

**Song start.** A turn song starts at 30 s by default ("Piosenka gra od", 0-90 s), not 0 s: many songs have a slow intro, and a fixed value is fairer than a random one (a random place can hit a fade-out). The test song and the Song list preview start at 0 s. There is no check against the song length (90 s is far under any song in the Collections).

## Design

Design notes:
- The board of the pause covers the two header buttons too. The app keeps them above the cover, because the host may want to explain the rules in a pause.
- There is no "Powtórz turę": one button for a new song is enough.
- The settings of a running game have no Song list. The host changes songs only in the lobby. In a game, "Pomiń i wyłącz piosenkę" handles a bad song.
- "Pauza" and "Pomiń i wyłącz piosenkę" are in the music bar, not in the right group.
- The Omit song button says "Pomiń i wyłącz piosenkę", also where a board still says "Pomiń piosenkę": "Pomiń piosenkę" is the Skip of a player.
- The Host sheet has no volume buttons and no "+15 s", although board F11 shows them: the Phone host gets no music controls. In the game "Host" sits next to the "me" bar, not inside it, because the bar is one button. In the lobby and on the results it sits under the header.
- The status says "tura: Kasia" (no possessive form of a name).
- The lobby settings window keeps the speaker in the side panel, not in the window.

## Code

- `src/frontend/tv/game/TvGame.tsx` (game screen, footer), `mainScreen.ts` (which main screen), `PauseCover.tsx` (the pause), `SongControls.tsx` (the music bar). `src/server/game/hostActions.ts` (pause, Omit song), `takeBackSong.ts` (what Omit song takes back), `removal.ts` (the removal of a player).
- `src/frontend/hostControls/` - the controls of both the TV and the Host sheet: `HostNextButton`, `UndoButton` and `EndGameButton`, the Players window (`players/`) and the Settings window (`settings/`). They take their texts from `useHostControls` and their actions from `useHostActions`, so none of them imports from a screen. `can.<action>` of the same hook says if a button is locked (`false`) or not.
- The TV and the Phone host each have their own Settings window, built from the pieces in `hostControls/settings/`. `TvSettingsDialog` adds what only the TV has (music, the choice of the Phone host, Players, the Song list, the target, the years, Replay song). `PhoneSettingsDialog` has only the shared pieces.
- `src/frontend/phone/host/PhoneHostArea.tsx` wraps the phone screens of every phase. It decides when the Host sheet is open, and provides the texts of the phone and the Player key, only when the player is the Phone host. `PhoneHostSheet.tsx` is the frame of the sheet, with one content for each phase: `LobbySheet`, `GameSheet`, `ResultsSheet`. `WindowAboveSheet.tsx` is the frame of a window that opens by itself above the sheet; `VerdictWindow.tsx` puts the Verdict in it.

## Decisions and limits

- `POST /api/host/game/end-game` (End game) works on the end screen and in a running game (it pauses the speaker). In the lobby it is refused (`not-playing`).
- `POST /api/host/game/replay-song` plays the song from the Song start at the volume of its step. It is refused while paused.
- `POST /api/host/game/stop-auto-advance` ("Zatrzymaj") stops the Auto-advance of the reveal and records no undo step. A stale `turnId` or no running game is a no-op success, because the TV may show an old turn. A turn that is not revealed is refused.
- The part of `TvGame` under the pause cover is `inert`. When a pause from another screen starts while the focus is in that part, the focus moves to "Wznów". While a request runs, the pause button only gets `aria-disabled`, so it keeps the focus.
- `Modal` calls `onClose` only for its own `close` event, so Esc in a nested window closes only that window.
- A Verdict (`POST /api/host/game/verdict`), Omit song (`omit-song`) and other host clicks name their turn (`turnId`, a random id that each turn gets when it starts), so a late click cannot hit the next song (`../architecture.md`). `STALE_TURN` in `move.ts` says per Move kind if a stale click is refused (`stale-turn`) or ignored. Only "Następny" and "Zatrzymaj" are ignored. A Verdict is not ignored, because the player did not get the Token and the host must know it.
- A Verdict from one screen can still come after "Następny" from the other screen. Then it does not count and the host sees "Ta tura już minęła". "Cofnij ruch" takes "Następny" back and opens the Verdict again. A Verdict that comes after an Undo of the Answer does not count either (`not-revealed`). Limit: when this "Następny" ends the game, the end screen shows no message.
- The Auto-advance cannot take the Token away: its clock starts only after the Verdict is saved.
- A Verdict has its own "in flight" and problem state (`isJudging` of `useHostActions`), so it does not wait for another host action, and an older action that ends later does not reset it. When a Verdict and another action are both refused, the screen shows the reason of the Verdict.
- A Verdict draws no Card, so it does not wait for a Card that still loads, and a Spotify failure does not refuse it. "Następny" can wait for that Card, and a Verdict sent after it still counts.
- `can` of `useHostActions` comes from three facts of the view and one column of the table. `canRunInPause` in `HOST_ACTIONS` says which actions work during a Pause. `next` says if Next has something to do. `isNobodyLeft` says if nobody is at the table: the Turn order is empty and nobody has a Turn skip. It blocks what plays the Song. `next` cannot replace it, because with an empty Deck `next` is the end of the game. `canOmitSong` says if Omit song is possible. It comes from the rule that refuses them (`hostActions.ts`), and a Card that still loads counts. `canRunInPause` repeats what the server rules know, so the simulator checks it for every action (`simulation.md`).
- The view says only yes or no about the Deck (`canOmitSong`). It does not say how many Cards are left. Everybody sees the TV, so everybody can see from the locked button that the last Card is in play.
- The Phone host sends a host action with the Player key, past `HOST_KEY`. The `senders` in `HOST_ACTIONS` (`src/shared/hostActions.ts`) say who may send each action. `createHostActionRoutes` (`hostActionRoutes.ts`) mounts an action once for each of its senders: at `/api/host<path>` (host key) and at `/api/player/phone-host<path>` (Player key). Only these are open to the Phone host: `game/next`, `game/pause`, `game/resume`, `game/undo`, `game/omit-song`, `game/verdict`, `game/end-game`, `game/settings`, `POST players` and `DELETE players/:id`. Every other path under `/api/player/phone-host` is 404. The phone route calls `requirePhoneHost` before it reads the body and again inside the change, so every request reads the current `settings.phoneHost`, and a change of the choice or a removal takes the right away at once. Any other key gets `not-phone-host`. The work after a change (the switched-off songs of Omit song and its Undo) runs for both routes.
- The Host sheet is its own part of the build. A phone loads it when the sheet opens for the first time, so the phones of the other players never load it. The shared host controls are in the main part, because the TV uses them. When the part is gone after an update of the server, the phone reloads the page.
- The browser puts the dialog that opened last on top. So the window of the Verdict is in the same `Suspense` as the Host sheet, after it: when the Answer comes while the code of the sheet still loads, the sheet opens first.
- `WindowAboveSheet` takes the focus itself, not with its first button, so a key that the host meant for a field does not give a Verdict. When it goes away, the focus goes back to the field. A time field does not drop a half typed time when another window takes its focus.
- `game/settings` from the phone refuses a body with `phoneHost` (400): a Player key must never give the host right to another player.
- `POST /api/host/game/start` refuses a second click (`already-started`) while the first still loads its cards. The route keeps the id of the Intro that it starts the game for, and there is no `await` between the check and the set, so two fast clicks cannot both pass. `stop-intro` is refused while this start runs. The ids of the Intro: [intro-and-rules.md](intro-and-rules.md).
- End game uses `endGame` of the game runtime, which does not wait for the deck loader, so it works while Spotify is down. The speaker pauses after the change, as for every game that stops (`musicEffect.ts`). With no Turn left, a failed pause is not shown.
- Removing the active player (`removePlayer`) drops the card, starts the next player's turn at once with a new card and ends a pause. When nobody is left, the turn stays revealed with outcome `ended`, with no clock, until the host adds a player. An empty deck or a new round with someone at the target ends the game: the removal uses the same `startNextTurn` as "Następny". The removal itself changes only the Turn order and gives back the Tokens of a Steal that will not be played. Removing another player can end the Steal window (`steal.md`).
- `Modal` opens the dialog only when it is not open yet: Strict Mode runs the effect twice, and `showModal` on an open dialog throws.
- `TimeField` and `RangeControl` wait with `useDebounce`. It sends the value that still waits when the component goes away, so a change just before the window closes is not lost. The window is gone by then, so a refusal of this last change of a setting is not shown. Limit: a reload during the wait loses the value.
- `RangeControl` holds back a value from another screen while the host holds the slider or a move is not sent yet. On release the slider shows that value, unless the host moved it later.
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
- Limit: `useSongTime` counts the song position on the TV, because the server knows it only for a Song file. A reload of the TV counts again from the Song start. Upgrade when the server also knows the position on the speaker.
