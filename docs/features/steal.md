# Steal

## What it does

- After the Answer, the other players get a steal window (default 10 s, setting "Okno kradzieży"). A player with a token presses "Kradnę!".
- The first player who presses is the thief of this window. There is one thief per window, no queue (a second press is `steal-taken`). The token is paid at once and stays paid.
- The steal clock stops for everyone while the thief selects a Position (the clock `thiefSelection`, setting "Złodziej na wybór miejsca", 10 s). The TV says "Czas stoi...". When the thief confirms, the steal clock runs on with the time it had left.
- The thief selects a free Position of the active player's timeline and confirms it ("Zatwierdź miejsce"). The active player's Position counts as taken. Two Cards of the same year have no Position between them (`turn.md`), so at least one Position is always free. A tap alone is only a Selection, not a Confirmed selection.
- A thief who runs out of time has no Confirmed selection. The token is lost and the window runs on.
- "Nie kradnę" is a final pass in this window. A player with 0 tokens counts as passed.
- The window ends early (reveal at once) when nobody can steal any more:
  - With no thief: every other player has passed or has no token. A Phoneless player with a token keeps the window open for its full time, because the host has no pass button. A Phoneless player with no token does not.
  - After a thief is done: only when every other player has a phone. With a Phoneless player at the table, with or without a token, the window runs its full time.
  - A thief who is still selecting keeps the window open.
- These changes can end the window: a pass, the end of the thief's Selection, a trade that spends the last token for a steal, and a removal. When the host removes a thief who is still selecting, the thief counts as done.
- A removal in a paused game does not reveal the card. The window ends at "Wznów", if nobody can steal then.
- With nobody who can steal, the window does not open: the reveal comes at once.
- Reveal: when the active Position is wrong, the card goes to the thief if the thief's Position is right (same-year rule). The card is inserted into the thief's timeline and counts as a steal. Otherwise it is a Dropped card.
- The active player can change nothing in the window. A trade by them is refused until the reveal (`not-revealed`). Other players may trade.
- Players with a Turn skip may steal. Phoneless players steal through the host (`phoneless-players.md`).
- "Cofnij ruch" takes back "Kradnę!", the Confirmed selection, the timeout and a pass.
- Removing the active player in the window drops the card and gives the tokens of the steals back. Removing a thief who is still selecting refunds that token.

## Design

Design notes:
- The steal button is lime (`steal` variant), not gold: lime is only for steals. One exception: the TV Reveal shows the new card of a right Position with a lime frame and a lime chip, as the board does (`turn.md`).
- The thief's Selection screen (`ThiefSelection`) has no "Wróć" button: a thief cannot back out, the clock runs.
- The TV reveal of a Stolen card keeps the Active player in the Player tab ("złe miejsce"). The Timeline box shows the thief's Timeline with a lime frame, and the steal result under the cards names the thief.

## Code

- `src/server/game/steal.ts` - `claimSteal`, `steal` (the Thief's Confirmed selection), `allPassed` (when the window may end early).
- `src/server/game/deadline.ts` - the Steal window is a Deadline (`table.turn.stealWindow`), as a Clock is. "Kradnę!" freezes it, and the Thief's Confirmed selection or timeout resumes it.
- `src/server/game/stealWindow.ts` - `checkStealWindow`: whether the window is open for this player. A Steal and a pass both start with it. After it they differ on purpose: a player may pass while another one is the thief.
- `src/server/game/spendRules.ts` - `spendRefusal`: who may claim a Steal now. The view's `canSteal` comes from it, so the phone's "Kradnę!" and the host's "Kradnij za" never differ from the rule.

## Decisions and limits

- Undo into the steal window gives it a full length again, not the time left at the snapshot.
- `stats.steals` counts only cards taken from another player's turn. A wrong steal costs a token and counts nothing.
- A press or a Confirmed selection after the deadline is refused (`not-stealing`, `time-over`): the `ClockTimer` fires a little after the deadline.
- A pass or a trade and the reveal it causes are one undo step (`endIfAllPassed`): when undone, the last player can still steal. A removal clears the undo steps, so its reveal cannot be undone.
- The phone keeps the thief's Selection in `PhoneGame` (`thiefSelection`), because a pause unmounts the task area and the Selection must survive it. Its key is the Card and the active player's Confirmed selection. After an Undo, an old Selection never shows for another Card, and it is never on the Position that the active player confirmed. A refusal or a network problem keeps the Selection, so the thief can try again. An accepted Steal clears it, also when the answer of the server was lost and only the view shows the Steal. `ThiefSelection` moves the focus to the first free Position on mount, because "Kradnę!" removed the button that had it; it does not do it when a Position is already selected (after a pause the focus must not jump away).
- Only a Confirmed selection counts as a steal: a Selection that is not sent when the time runs out is not one (the token is paid at "Kradnę!"). A thief whose time ran out without a Confirmed selection gets its own message (`StealDone`) and no check, and `OtherSteals` does not show them as stealing. While the thief selects, the window stands still; once the Confirmed selection is sent it runs on. The pass ("Nie kradnę") is final. `gameScreen` gives `stealDone` also for a Thief's Selection that ran out of time.
- `DrainButton` ("Kradnę!"): the lime layer and the lit frame follow the real window, not a fixed loop: they start from the time left in the view and stand still while it is frozen. They are CSS animations (`transform`, `opacity`) that the browser runs at full frame rate; a React value set 10 times a second made them jump. They follow the clock as the rings do (`ui.md`). Only the seconds come from `useCountdown`.
- The game saves the thief as `table.turn.thief` (`selecting` while the clock `thiefSelection` runs) and the Thief's Confirmed selection as `table.turn.steals`. A game saved in a steal window under the old names still loads: the old-data reader maps them (step 10 of `game`). The old fields `stealEndsAt`, `stealRemaining` and `stealMs` of a Turn load as `stealWindow` (`endsAt`, `leftMs`, `ms`), also in the undo steps (step 11 of `game`).
