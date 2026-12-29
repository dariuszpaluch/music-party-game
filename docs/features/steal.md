# Steal

## What it does

- After the Answer, the other players get a steal window (default 10 s, setting "Okno kradzieży"). A player with a token presses "Kradnę!".
- The first player who presses is the thief of this window. There is one thief per window, no queue (a second press is `steal-taken`). The token is paid at once and stays paid.
- The steal clock stops for everyone while the thief selects a Position (the clock `thiefSelection`, setting "Złodziej na wybór miejsca", 10 s). The TV says "Czas stoi...". When the time of the thief runs out with no Selection, the steal clock runs on with the time it had left.
- The thief selects a free Position of the active player's timeline and confirms it ("Zatwierdź"). The active player's Position counts as taken. Two Cards of the same year have no Position between them (`turn.md`), so at least one Position is always free. A tap alone is only a Selection. The thief can change it until they confirm or the time runs out.
- Each tap of the thief shows on the TV at once: the Thief's place, narrow and in the thief's colour, stands in the tapped Position, with the avatar, the name and "kradnie". Before the first tap there is none. Its border is dashed and pulses until the thief confirms. Then it is solid and steady, and the TV says "Tomek kradnie" next to the steal clock.
- After the thief confirms, nobody else can steal. The TV shows the Timeline with both Positions for 5 s (`STEAL_SHOWN_MS`), and then the reveal comes. The server counts the 5 s, so the phones and the louder music wait for them too. It is always 5 s, also with a Phoneless player at the table or after passes. A pause stops them. The host can end them with "Odsłoń kartę".
- When the time of the thief runs out, the server confirms the last tapped Position, as it does for the active player (`turn.md`). Everything goes on as after "Zatwierdź".
- A thief who tapped nothing in time has no Confirmed selection. The token is lost and the window runs on. The Selection of a thief whom the host removed does not count.
- "Nie kradnę" is a final pass in this window. A player with 0 tokens counts as passed.
- The window ends early (reveal at once) when nobody can steal any more:
  - With no thief: every other player has passed or has no token. A Phoneless player with a token keeps the window open for its full time, because the host has no pass button. A Phoneless player with no token does not.
  - After a thief whose time ran out with no Selection: only when every other player has a phone. With a Phoneless player at the table, with or without a token, the window runs its full time.
  - A thief who is still selecting keeps the window open.
- One check after every change ends the window. For example, a pass, the end of the thief's Selection, a trade that spends the last token for a steal, or a removal can leave nobody who can steal. When the host removes a thief who confirmed, the 5 s run on. When the host removes a thief who is still selecting, nobody else can steal in that window. When a Phoneless player stays at the table, the window goes on after the clock of the thief's Selection ends.
- A removal in a paused game does not reveal the card. The window ends at "Wznów", if nobody can steal then.
- With nobody who can steal, the window does not open: the reveal comes at once.
- In a tie-break only the tied leaders can steal. The others count as passed from the start of the window, so their tokens neither open it nor keep it open. A player who joins in the window counts as passed too. Their "Kradnę!" or "Nie kradnę" is refused with `already-passed`.
- Reveal: when the active Position is wrong, the card goes to the thief if the thief's Position is right (same-year rule). The card is inserted into the thief's timeline and counts as a steal. Otherwise it is a Dropped card.
- The active player can change nothing in the window. A trade by them is refused until the reveal (`not-revealed`). Other players may trade.
- Players with a Turn skip may steal, but not in a tie-break. Phoneless players steal through the host (`phoneless-players.md`).
- "Cofnij ruch" takes back "Kradnę!", the Confirmed selection, the timeout and a pass.
- Removing the active player in the window drops the card and gives the tokens of the steals back.

## Design

Design notes:
- The steal button is lime (`steal` variant), not gold: lime is only for steals. One exception: the TV Reveal shows the new card of a right Position with a lime frame and a lime chip, as the board does (`turn.md`).
- The Thief's place has the colour of the thief, not lime: it says who steals. The call and the clock stay lime. With reduced motion it does not pulse, and only the border tells the two states apart.
- The Thief's place counts as no Card in a row, so no Card changes its row because of it. It stands beside a full row, and the row grows to both sides. On a narrow screen the space between the places shrinks instead. A very wide name of the thief next to the steal clock is cut, so it never covers the name of the active player. Between two rows it stands at the start of the lower row.
- When the thief taps a Position in a row off screen, the TV Timeline scrolls only as far as it must to show that row (`turn.md`).
- A name that is too wide for the Thief's place or for the call is cut with "...". The player list has it in full.
- For a Phoneless thief the Thief's place shows only after the host's click, because that click confirms at once.
- The thief's Selection screen (`ThiefSelection`) has no "Wróć" button: a thief cannot back out, the clock runs.
- The TV Reveal shows the result of a Steal only on the Timeline of the Active player, never the thief's Timeline and nothing under the cards. The Thief's place stays where the thief put it and says how the Steal ended:
  - Won: a lime check, "kradnie!" and "+1 karta". One lime frame holds it and the new card. The "?" card of the Active player stays in the wrong Position, grey, with a red cross and "pudło". It goes off like an old neon tube.
  - Failed: a red cross, "pudło" and "−1 żeton". When the Active player was right, the new card has the lime chip with the player's name, as in a Reveal without a Steal. The board has a second narrow mark for the Active player there, but two marks do not fit beside a full row. When nobody was right, the card drops as in a Reveal without a Steal.
- A thief whose time ran out with no Selection has no Position, so there is nothing on the Timeline. The player list shows a red tag "czas minął". The board says "nie zdążył", but the app does not know the gender of a player.
- On a Timeline of three rows or more the row of the new card always shows in the Reveal. The other row on screen is the one below it, or the one above it when the failed choice is there. When a failed Steal is still off screen, the player list shows a red tag "pudło" for the thief.

## Code

- `src/server/game/steal.ts` - `claimSteal`, `selectSteal` (a tap of the Thief), `steal` (the Thief's Confirmed selection; both refuse in the same cases), `endStealWindow` (reveals when nobody can steal any more). `settleGame` (`clock.ts`) runs `endStealWindow` after every change, so no rule calls it.
- `src/server/game/deadline.ts` - the Steal window is a Deadline (`table.turn.stealWindow`), as a Clock is. "Kradnę!" freezes it, and the timeout of a Thief with no Selection resumes it. The Thief's Confirmed selection starts it again with 5 s.
- `src/server/game/stealWindow.ts` - `playerStealRefusal`: the one rule of who can steal, with the tie-break in it. The start of the window, its end, the refusal of a Steal and of a pass, and the list of passed players in the views use it. `checkStealWindow`: whether the window is open. A Steal and a pass both start with it. After it they differ on purpose: a player may pass while another one is the thief.
- `src/server/game/spendRules.ts` - `spendRefusal`: who may claim a Steal now. The view's `canSteal` comes from it, so the phone's "Kradnę!" and the host's "Kradnij za" never differ from the rule.
- `src/frontend/phone/useSelection.ts` - sends the taps of the thief as it sends those of the active player (`turn.md`): `STEAL_MOVES` and `TURN_MOVES` name the Moves.
- `src/frontend/tv/game/turn/ThiefPlaceContent.tsx` - `ThiefPlaceContent`, the content of the Thief's place. `TvTimeline` puts it between the Cards (`thief`). In the Reveal `RevealTimeline` gives it, with the result of the Steal.

## Decisions and limits

- Undo into the steal window gives it a full length again, not the time left at the snapshot.
- `stats.steals` counts only cards taken from another player's turn. A wrong steal costs a token and counts nothing.
- A press or a Confirmed selection after the deadline is refused (`not-stealing`, `time-over`): the `ClockTimer` fires a little after the deadline.
- A pass or a trade and the reveal it causes are one undo step, and so are the timeout of a thief with no Selection and its reveal: the undo step keeps the game from before the Move. The Confirmed selection of the thief and its reveal are two steps, because the reveal comes 5 s later. When a pass or a trade is undone, the last player can still steal. A removal clears the undo steps, so its reveal cannot be undone.
- The server keeps the thief's Selection (`turn.thief.selection`), so it survives a reload of the phone and a pause. It is in every view, as the Selection of the active player is: only the number of the Position, never if it is right. A tap makes no undo step and changes neither the Token, the clocks nor the music. A tap that comes after the Confirmed selection is refused (`already-stole`), and the phone shows nothing for it. After an Undo of the Confirmed selection or of the timeout, the last Selection is back.
- `ThiefSelection` moves the focus to the first free Position on mount, because "Kradnę!" removed the button that had it. It does not do it when a Position is already selected (after a pause the focus must not jump away). A refusal or a network problem keeps the Selection, so the thief can try again.
- Only a Confirmed selection counts as a steal. `thiefTimeout` makes it from the Selection when the time runs out: the TV showed that Position to everybody, and the token is paid. A thief whose time ran out without a Confirmed selection gets its own message (`StealDone`) and no check, and `OtherSteals` does not show them as stealing. While the thief selects, the window stands still; once the Confirmed selection is sent the 5 s run. The pass ("Nie kradnę") is final. `gameScreen` gives `stealDone` also for a Thief who ran out of time.
- `DrainButton` ("Kradnę!"): the lime layer and the lit frame follow the real window, not a fixed loop: they start from the time left in the view and stand still while it is frozen. They are CSS animations (`transform`, `opacity`) that the browser runs at full frame rate; a React value set 10 times a second made them jump. They follow the clock as the rings do (`ui.md`). Only the seconds come from `useCountdown`.
- The game saves only real passes (`table.turn.passed`). The views add the players outside the tie-break. An older saved game can have these players in the list, and it works the same.
- The game saves the thief as `table.turn.thief` (`selecting` while the clock `thiefSelection` runs, `selection` for the last tap) and the Thief's Confirmed selection as `table.turn.steals`. A game saved without `selection` loads with no Selection.
