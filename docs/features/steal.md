# Steal

## What it does

- After the lock-in, the other players get a steal window (default 10 s, setting "Okno kradzieży"). A player with a token presses "Kradnę!".
- The first player who presses is the thief of this window. There is one thief per window, no queue (a second press is `steal-taken`). The token is paid at once and stays paid.
- The steal clock stops for everyone while the thief picks a Position (the clock "Złodziej na wybór miejsca", 10 s). The TV says "Czas stoi...". When the thief picks, the steal clock runs on with the time it had left.
- The thief picks a free Position of the active player's timeline and confirms it ("Zatwierdź miejsce"). The active player's Position counts as taken. A tap alone is not a pick.
- A thief who runs out of time has no pick. The token is lost and the window runs on.
- "Nie kradnę" is a final pass in this window. A player with 0 tokens counts as passed.
- The window ends early (reveal at once) when nobody can steal any more: a thief has finished, or every other player has passed or has no token. A thief who is still picking keeps the window open. When any other player is a Phoneless player, the window always runs its full time (the host steals for that player; the host has no pass button).
- With nobody who can steal, the window does not open: the reveal comes at once.
- Reveal: when the active Position is wrong, the card goes to the thief if the thief's Position is right (same-year rule). The card is inserted into the thief's timeline and counts as a steal. Otherwise it is a Dropped card.
- The active player can change nothing in the window. A trade by them is refused (`locked-in`). Other players may trade.
- Players with a Turn skip may steal. Phoneless players steal through the host (`phoneless-players.md`).
- "Cofnij ruch" takes back "Kradnę!", the pick, the timeout and a pass.
- Removing the active player in the window drops the card and gives the tokens of the steals back. Removing a thief who is still picking refunds that token.

## Design

Design notes:
- The steal button is lime (`steal` variant), not gold: lime is only for steals.
- The steal pick has no "Wróć" button: a thief cannot back out, the clock runs.

## Code

- `src/server/game/steal.ts` - `claimSteal`, `steal` (the pick), `allPassed` (when the window may end early).

## Decisions and limits

- Undo into the steal window gives it a full length again, not the time left at the snapshot.
- `stats.steals` counts only cards taken from another player's turn. A wrong steal costs a token and counts nothing.
- A press or a pick after the deadline is refused (`not-stealing`, `time-over`): the timer fires a little after the deadline.
- A pass and the reveal it causes are one undo step (`endIfAllPassed`): when undone, the last player can still steal.
- The phone keeps the thief's selected Position in `PhoneGame` (`stealPick`, keyed by round and active player), because a pause unmounts the task area and the pick must survive it. `StealPick` moves the focus to the first free Position on mount, because "Kradnę!" removed the button that had it; it does not do it when a Position is already picked (after a pause the focus must not jump away).
- Only a sent pick counts as a steal: a Position that is still selected when the time runs out is not one (the token is paid at "Kradnę!"). A thief whose time ran out without a pick gets its own message (`StealDone`) and no check, and `OtherSteals` does not show them as stealing. While the thief picks, the window stands still; once the pick is sent it runs on. The pass ("Nie kradnę") is final. `watchStage` gives `stealdone` also for a thief pick that ran out of time.
- `DrainButton` ("Kradnę!"): the lime layer and the lit frame follow the real window (`useCountdown`: they start from the time left in the view and stand still while it is frozen), not a fixed loop.
