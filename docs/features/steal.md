# Steal

## What it does

- After the lock-in, the other players get a steal window (default 10 s, setting "Okno kradzieży"). A player with a token presses "Kradnę!".
- The first player who presses is the thief of this window. There is one thief per window, no queue (a second press is `steal-taken`). The token is paid at once and stays paid.
- The steal clock stops for everyone while the thief picks a gap (the clock "Złodziej na wybór luki", 10 s). The TV says "Czas stoi...". When the thief picks, the steal clock runs on with the time it had left.
- The thief picks a free gap of the active player's timeline and confirms it ("Zatwierdź miejsce"). The active player's gap counts as taken. A tap alone is not a pick.
- A thief who runs out of time has no pick. The token is lost and the window runs on.
- "Nie kradnę" is a final pass in this window. A player with 0 tokens counts as passed, and the offer says "Nie masz żetonu na kradzież".
- The window ends early (reveal at once) when nobody can steal any more: a thief has finished, or every other player has passed or has no token. A thief who is still picking keeps the window open. When any other seat has no phone, the window always runs its full time (the host steals for that seat; the host has no pass button).
- With nobody who can steal, the window does not open: the reveal comes at once.
- Reveal: when the active gap is wrong, the card goes to the thief if the thief's gap is right (same-year rule). The card is inserted into the thief's timeline and counts as a steal. Otherwise it is discarded.
- The active player can change nothing in the window. A trade by them is refused (`locked-in`). Other players may trade.
- Late (pending) players may steal. Players without a phone steal through the host (`no-phone-mode.md`).
- Pause freezes the window (and the thief clock). "Cofnij ruch" takes back "Kradnę!", the pick, the timeout and a pass.
- Removing the active player in the window discards the card and gives the tokens of the steals back. Removing a thief who is still picking refunds that token.

## Design

Boards: `Host-Steal`, `Host-Flow-Steal`, `Host-Reveal-Anim-Stolen`, `Host-Turn-StealPause`, `Phone-Steal`, `Phone-Mini-A-steal`, `-spick`, `-sdone`, `-osteal`, `-swin`, `-sbad`.

TV: the dashed gap with a "Kradzież · <name> · −1 żeton" card in the stolen gap (`steal-gap`); the thief's row says "kradnie" (and "wybiera lukę..."); passed players are dimmed (the whole row); the steal result is a strip at the bottom of the timeline box. The reveal show has the "KRADNIE!" tube and the card flying to the thief.

Phone: the offer shows the drain timer, "Kradnę!" (lime `steal` button with the cost) and "Nie kradnę". Others see "<name> kradnie..." and a disabled button. The thief's phone says only "Wybierz miejsce". A thief who timed out sees "Nie zdążyłeś wybrać luki. Żeton przepadł."

Differences from the canvas:
- The steal button is lime (`steal` variant), not gold: lime is only for steals.
- The steal pick has no "Wróć" button: a thief cannot back out, the clock runs.
- The thief scene of the reveal is not the full `Host-Steal` screen. The flying card ends in the summary.
- The steal and thief clocks have no progress pills.

## Code

- `src/server/game/steal.ts` - `startSteal`, `claimSteal`, `passSteal`, `steal` (the pick), `thiefTimeout`, `finishSteal`, `endSteal`, `allPassed`, `endIfAllPassed`.
- `src/server/game/clock.ts`, `clockTimer.ts` - the thief clock and the timer.
- Routes: `POST /api/player/steal/claim`, `/steal`, `/steal/pass`; host `host-play/steal/*` (no-phone).
- `src/frontend/phone/StealOffer.tsx`, `StealPick.tsx`, `StealInfo.tsx`; `src/frontend/host/game/TurnMain.tsx`, `TimelineMarks.tsx`, `RevealMain.tsx`, `RevealAnimation.tsx`.

## Decisions and limits

- The turn step `stealing` lies between the lock-in and `revealed`. The view sends `remainingMs` and the screen counts from its own clock, so a wrong clock on the TV does not matter.
- `stealMs` (an app option) is a fixed length for tests and e2e. In e2e the steal window is long and moved by the test (`party.endStealWindow()`), not by a real wait.
- A restart re-arms the timer from the saved deadline. A passed deadline reveals at once.
- Undo into the steal window gives it a full length again, not the time left at the snapshot.
- `stats.steals` counts only cards taken from another player's turn. A wrong steal costs a token and counts nothing.
- The simulator treats a thief the host removed as never getting the card.

## Tests

- Jest: `server/game/steal.test.ts`, `stealRoutes.test.ts`, `clockTimer.test.ts`, `undo.test.ts`, `frontend/phone/StealScreens.test.tsx`.
- e2e: `steal.spec.ts`, `party-steal.spec.ts`, `party.spec.ts`, `revealAnimation.spec.ts`.
