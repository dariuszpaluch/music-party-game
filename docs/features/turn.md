# Turn

One player at a time is active. The phone of the active player gives the Position and the answer. The TV shows the timeline and the clocks. A song plays on the speaker.

## What it does

1. **Selection.** The active player gets a hidden song and taps a Position (Position 0 = before the first card). A tap is only a Selection: the TV shows it at once, and a reload keeps it. "Zatwierdź" makes it the Confirmed selection.
2. **Ask** ("Znasz tytuł i wykonawcę?", phone turns only). NIE, or no answer in 10 s, gives the Answer with no title and no token, and the steal window opens at once. TAK starts the Answer step.
3. **Answer step.** The host setting "Tytuł na telefonie" decides for all players: typed or out loud. Time out gives the Answer with no title.
4. **Steal window.** See `steal.md`. With nobody who can steal, the reveal comes at once.
5. **Reveal.** The TV plays the reveal show, then the summary. The host judges an answer if needed. "Następny" (or the auto-advance) starts the next turn, the next round, a tie-break or the end (`game-end.md`). Players with a Turn skip join the order when a new round starts.

Position rules:
- Two Cards of the same year have no Position between them, because the Positions around them are right for that year too. In 1987, 1988, 1988, 2008 the player can choose: before 1987, 1987-1988, 1988-2008, after 2008. Neighbour years keep the Position between them.
- The numbers of the other Positions do not change: here they are 0, 1, 3 and 4.
- The server refuses the left-out Position for a Selection, a Confirmed selection and a Steal (`bad-position`). The Answer still takes it, so a game saved by an older version goes on to its Reveal. When such a game loads with a Selection there that is not confirmed, the Selection goes away and the player taps again.

Reveal rules:
- A card with the same year fits just before or just after a card of that year. A right Position puts the card exactly in the Position of the Answer.
- A wrong Position gives the card to the first thief whose Confirmed selection is right, or it is a Dropped card. The phone then hints: "Ta piosenka jest z 1988 - miejsce było między 1983 a 1992."

Answer rules:
- A typed answer is checked by the app (`checkAnswer`): title and artist must both match, small typos pass (none below 4 characters, so very short texts must match exactly). The cleaning is in `text/normalize.ts`.
- A title "A / B" matches as a whole or as one half. A title also matches without its bracket text, and "and" / "i" are dropped.
- Several artists split on `&`, `x`, `with`, `feat.` and more. One artist in common is enough.
- A right typed answer gives +1 token at once, also on a wrong Position.
- Every other answer (spoken, empty, wrong) waits for the host: "+1 żeton" or "Nie" on the TV. The host decides once. "Cofnij ruch" opens the verdict again.
- When the host chose a Phone host (`host-controls.md`), the phone of the Phone host shows the open Verdict: the answer, the right Answer and "Źle" / "Dobrze · +1 żeton". This also happens in the Phone host's own Turn. The first Verdict counts, from the TV or from the phone.
- Selection timeout, NIE, and a removed player have no answer and no verdict.
- At the token cap a right answer shows "bez żetonu (maks.)", and the host may still reject it.

Clocks (times: "Ustawienia" > "Czasy", 5-180 s; defaults in `settings.ts`):
- Selection ends: the Selection becomes the Confirmed selection. With no Selection the card drops (outcome `timeout`, no token, no steal window).
- Ask step ends as NIE. Answer step ends as an Answer with no title. Auto-advance ends as "Następny". Steal clocks: `steal.md`.
- A clock reads its time when it starts and keeps it. A settings change applies from the next clock.
- A new song (skip, "Powtórz turę", "Wyłącz piosenkę") starts the Selection clock again.
- An Answer after the deadline is refused (`time-over`). The `ClockTimer` fires a little after the deadline, and a Confirmed selection that comes too late must not win.
- Pause freezes every clock. Resume sets a new deadline. A server restart keeps the saved deadline.
- Auto-advance waits for the host's verdict, and does not run after the host stops it (pause icon next to "Następny"; not an undo step).

## Design

Design notes:
- The phone text of the Verdict has no grammatical gender ("Twoja odpowiedź", "oceniasz ją Ty"), also for other players ("Odpowiedź: Kasia"). The board says "Powiedziałaś" and "Kasia powiedziała": the app does not know the gender of a player. The board calls the Phone host "admin"; the app says "host na telefonie".
- The TV turn has two parts that keep their place and size in every step (layout A). On the left the Player tab (avatar, name, status) joins the Timeline in one L shape. On the right, in the corner of the L, the song part shows the Clock of the step. The Timeline has no header: the Player tab says whose it is.
- The TV Timeline of the Turn has one card size for each screen, from the first Card to a Target of 20: a larger screen has larger cards. The number of Cards, the step, the Selection and the Confirmed selection change neither the size nor the height at which the cards stand, so nothing jumps in a Turn. A wider screen has more cards in a row, and two rows show. More rows scroll by whole rows, and a bar on the right shows which rows are on screen. Before the first tap the start of the Timeline shows. From the first tap the "?" card shows in the Position, and after each tap the Timeline scrolls so that its row is the upper one (the last row shows the last two rows). With reduced motion it jumps.
- The "?" card is the choice of the Active player: a black card in the colour of the player, with "gra teraz". A chip on its top edge shows the avatar and the name of the player.
- The TV shows each tap before "Zatwierdź", on purpose: the others see the player hesitate. During the Selection the "?" card pulses and the chip says "Kasia wybiera". After "Zatwierdź" the card is steady and the chip says "Kasia", until the Reveal. With reduced motion the card does not pulse, and only the chip tells the two states apart. The chip may be wider than the card, over the space next to it, so a common name fits. A very wide name is cut, never the word "wybiera".
- The view sends only the number of the Position. Before the Reveal it never says if the Position is right, and has no title or year of the song.
- The phones of the other players do not show the Selection. They say "Wybiera miejsce dla piosenki."
- The Timeline that the host clicks for a Phoneless player has the same card size. Each Position is a narrow button as high as a card, with "Tutaj". The buttons take room, so a row can have fewer cards than in the turn of a player with a phone. Each row keeps room for one more button, so the Position after the last card is always in the row of that card. Two cards of the same year have an empty space between them, so the cards of all rows stay in columns.
- That Timeline shows whole rows only: two, and the host scrolls to the rest. The scroll bar lies in the side space of the box, so it takes no room from the cards. In the Answer step on a laptop, the fields of the host take the room of the second row, so one row shows. A new step scrolls to the row of the chosen Position. On a laptop the space around the cards is smaller in the whole Turn of a Phoneless player, also in the Reveal, so two rows fit above the host panel and the cards keep their height.
- The chosen Position shows the name of the player on a chip in the player's colour. The board also has the name inside the button, but the button is too narrow for most names. The chip starts at the edge of the button and goes over the card next to it, so a long name is never cut.
- The Thief's place (`steal.md`) counts as no place of a row. In a Steal window the row of the "?" card stays the upper one when the row of the thief shows too. When it does not, the Timeline scrolls only as far as it must to show it, so the "?" card can go off screen. Without the Thief's place, and at the Reveal, the Timeline goes back to the row of the "?" card.
- The TV reveal keeps layout A: the Player tab and the song part keep their boxes, so nothing jumps. The tab is the same as in the Turn ("Teraz gra", avatar and name of the same size). The line under the name shows a chip with the result ("dobre miejsce" or the text of the outcome), with no sentence: the Timeline shows where the card went. The song part shows the song card (cover, artist, year, title).
- The typed answer and its Verdict sit under the cards, at the bottom of the Timeline box, not in the tab as on the board: a long answer (up to 2 × 80 characters) and the Verdict buttons do not fit into the tab row. The cards stay where the turn showed them.
- The reveal draws the Timeline with `TvTimeline`, as the turn does. The card of the Turn takes the place of the "?" card, so the Timeline shows the same rows and the black card turns into the song card. A Stolen card shows in the thief's Timeline, and the rows go to its row. The rows sit at the top of the Timeline box, also in the turn. The answer under the rows takes its room from the rows (on 1440x810, two rows and an answer row do not fit), so the window cuts the row without the new card: the lower row, or the upper row when the new card is in the lower row. Then the rows move up by the height of the answer, not by a whole row. A Target of 15 on a 21:9 screen fits in two rows (8 + 7) with no scroll.
- The new card of a right Position has a lime frame and a lime chip with the player's name, where the turn showed the chip of the "?" card: on the top edge of the card, because the row above leaves no room. This follows the board, though lime is otherwise only for steals (`steal.md`). A Dropped card keeps its red frame and the "odpada" chip in the same place. After its fall its place closes: the next cards move up one place, also from the next row. With reduced motion it does not fall and stays in its place. A Stolen card keeps its frame in the colour of its year.
- The TV player list shows a Podium over the list, but only after the first point of the game: before it, all players are equal and a podium says nothing. Players who are equal on Cards and Tokens share a step (1, 1, 3), and the label then names every tied leader. The podium is drawn 2-1-3; a screen reader reads it in place order.
- The podium opens once: its height grows from 0 and it slides in from the top, so the list moves down. `TvGame` remembers that it was shown, because the turn and the reveal each mount their own player list. A TV that loads after the first point shows it at once. With reduced motion it is in place at once.
- No progress pills on the TV turn clock. The Answer step clock is blue (not yellow).
- Texts avoid gendered verbs and genitive names ("tura: Kasia"). Do not decline a player name in code.
- On the phones of the other players, the Reveal starts with the avatar of the Active player and "Tura: Kasia" in the player's colour, over the song card. A guest then does not take it for their own result. A thief sees their own Steal result instead.
- After the reveal show, a card that landed on my timeline is marked there and not shown as a separate row on my phone. Other phones see the song as a row.
- The reveal show does not replay on a repeated turn (same turn id). It and the intro do not pause the game. A pause during the show (from the phone of the Phone host) stops it, and it plays from its start after "Wznów". It ends within 7 s (`MAX_SHOW_S`), because the room waits for the summary.

## Code

- The turn steps are `placing` (the Selection, the Ask step and the Answer step), `stealing` and `revealed`.
- The Turn is one type per step (`turnSchema` in `src/server/game/state.ts`), so a rule can read only what its step has.
- A Turn that ends with no Answer is `revealed` with the outcome `timeout` (the Selection clock ran out) or `ended` (the active player left). It has no Position, no Answer and no Steals.
- The view of a Turn (`TurnView` in `src/shared/game.ts`) has the same steps. It names every field in every step: what a step does not have is `null`.
- `src/server/game/turn.ts` - the rules of one Turn. `src/shared/positions.ts` - `positionsOf`: the Positions of a Timeline, one rule for the phone, the TV and the server. `timeline.ts` - the Timeline: `placementIsRight`, `isOnTimeline` and the two ways to put a Card in. `insertAt` keeps the Position of a right Answer, also next to Cards of the same year. `insertSorted` finds the place by the year, for a Steal and a Trade (ported from Needledrop, MIT). `nextTurn.ts` - `startNextTurn` moves the game to the next Turn, for "Następny" and for the removal of the Active player. The TV view sends who plays next from `whoComesNext`, the same rule without the Card (`next`). `answer.ts` - `checkAnswer`. `clock.ts` - `settleClock`: it runs after every change, so a rule that makes a new step needs no clock code (`../architecture.md`).
- `src/frontend/tv/game/mainScreen.ts` - `mainScreen` chooses the main TV screen (`turn`, `revealAnimation`, `reveal`, `nobody`) with its data. `nextLabelOf` (`src/frontend/hostControls/nextLabel.ts`) gives the "Następny" label. `TvGame` only switches on the kind. The Turn it gives to `TurnMain` (`tv/game/turn/`) is not revealed yet, and only a Reveal with a Position has an animation. `PlayerBoard` is the L layout (`tab`, `song`, the Timeline as children) of the turn and of the reveal (`RevealMain`, `tv/game/reveal/`), `PlayerTab` the Player tab, and `TurnSong` the Clock of the step. `TvTimeline` draws the Timeline in rows from the places its caller gives; `timelineRowsOf` (`timelineRows.ts`) is the rule of the rows and the scroll. `HostTimeline` draws the Timeline with the Positions the host clicks. `MysteryCard` is the "?" card, and `ThiefPlaceContent` the content of the Thief's place.
- `src/frontend/tv/game/podium.ts` - `podiumOf` gives the Podium from the one ranking rule (`rankByScore`), or `null` before the first point. `PlayerList` draws it.

## Decisions and limits

- The phone does not show which part of the answer failed.
- The phone sends the taps of the Selection, also of a thief, one at a time, and a newer tap replaces the one that waits (`useSelection.ts`). So a fast player always ends in the last Position. "Zatwierdź" carries its own Position: it drops the taps and goes at once. The Positions are off until it has its answer. The answer to a tap can come before its view: the phone then keeps the tap until that view, because the old view would hide it for a moment.
- A tap or a "Zatwierdź" with no answer fails after 4 s, so weak Wi-Fi does not block the next tap. A tap that waits is not sent to another song or after the Selection screen closes.
- The Selection and the typed answer survive a reload: the server keeps the Selection, and the typed answer is kept in `sessionStorage` (one draft, keyed by the Card: `cardKey` of the turn view) and cleared at the Answer.
- The player's skip works in the Selection on the phone. The server also allows it in the Answer step.
- "Powtórz turę" and "Wyłącz piosenkę" work in the placing step (also in the Answer step), not after the Answer.
- A song that Spotify cannot play (`song-unavailable`) is a Dropped card and the same player gets the next card, up to 5 in a row. After the Answer the card stays and the host sees the problem. Speaker and login problems keep the card. The host sees "Spróbuj ponownie", or "Połącz Spotify" when the login is lost.
- The server refuses a Selection (`already-confirmed`) once the Position is confirmed: a tap can arrive after "Zatwierdź", and the TV must show the Position that counts. NIE and the timeouts of the Ask step and the Answer step give the Answer at the Confirmed selection. The phone shows no error for such a tap, and only for such a tap.
- `checkAnswer` also tries the title with the bracket text kept, because the cleaning cuts a bracket part and some titles have it in the name ("(I Can't Get No) Satisfaction").
- `createClockTimer` arms one `setTimeout` for the next deadline and arms again after every fire, because a `setTimeout` can fire a millisecond early. When a clock change is refused (Spotify is down), the deadline stays in the past, so the `ClockTimer` tries again after `RETRY_MS`. Its `setTimeout` is `unref`ed: a clock that still runs must not keep a test or a shutting-down server alive.
- A clock that ends in "Następny" is recorded as a host move in the undo stack, not as a move of the player whose turn it was.
- A pause in the reveal show starts the show again, but the Auto-advance clock goes on with the time it had left. With a short Auto-advance the next Turn can start during the show, and the room does not see the summary.
- A turn that starts in a paused game waits with its full time until "Wznów".
- Text matching (`text/normalize.ts`): "ł" has no accent form, so it is mapped by hand. The cleaning cuts brackets, " - 2004 Remaster" and "feat. ...", but keeps the original text when nothing else is left. A leading "The" is dropped from an artist. `primaryArtistWords` is for a search query ("Jay-Z & Alicia Keys" gives "jay z"). A typed answer and a card use the same artist list, so one artist in common is enough.
- On the phone a tap on a Position is only a Selection: the server keeps it for a reload and for the timeout. "Zatwierdź" makes it the Confirmed selection and starts the ask step. When the Selection clock runs out with a Selection, the server confirms it. The phone shows the tap at once. When no tap waits for its answer, the phone shows the Selection of the last view, also after an undo or a failed tap.
- The open timeline sheet would cover what a player must do in time, so `MeBar` is disabled on the screens in `URGENT` ("Kradnę!", the Thief's Selection, the Ask step and the Answer step). `say` and `type` exist only while a Position is confirmed.
- The skip question ("Tak / Nie", `useSpend`) lives on the Selection screen only, and only while the player can pay for it. It closes when the turn or its step changes (`turnKey`), when the Position is confirmed, or when the action stops being possible (a pause keeps it, tokens spent elsewhere close it).
- `TypeScreen` keeps the typed answer for a reload (`draft.ts`: one draft, `sessionStorage`) and does not send it when the time runs out. A refused Answer leaves the turn open, so the draft is saved again. "Not your turn" on a phone means the live view is a moment behind: it shows no error and moves on by itself. The draft is keyed by `cardKey`: a new Card (Skip, Repeat turn, Omit song, the next Turn) starts with an empty draft, and an Undo back to the Selection of the same Card keeps it. `cardKey` is a hash of the turn id, so the phone does not get the id that host clicks name, and it holds no song data. The draft is also cleared when the game is not `playing`. The bonus line under the title field is hidden at the token cap, because a good answer wins no token there.
- The result screen shows the token for a title only once it is granted, not while the host's verdict is open. `answerNote` shows a note when the host has not decided yet or the token cap stopped the token, and nothing for no answer, a "Nie" or a granted token.
- `AskStepScreen`: TAK starts the Answer step; NIE gives the Answer with no title, and the steal window opens. The small ring over the chip is the 10 s of the question.
- In a tie-break only the tied leaders take turns; a player with a Turn skip goes last in the turn order. The TV does not work out who plays next: it shows `next` of the TV view (`whoComesNext` on the server, without the Card of that Turn) on the "Następny" button and as "następny" in the player list.
