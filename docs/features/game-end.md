# Game end

## What it does

- The host sets the target in the lobby settings ("Cel: liczba kart", 5-15, default 10). It is copied to the game at the start. It cannot change after the start (`already-started`).
- The game ends when "Następny" is pressed at the end of a round (the order wraps to its first seat) and a player has at least the target number of cards. Everyone then had the same number of turns. Steals and trades count the same: only the cards at the wrap matter.
- An empty deck ends the game at "Następny", even in the middle of a round. Removing the active player follows the same rules.
- After someone reaches the target, the TV header and the phones show "Ostatnia runda". On the last turn the button says "Pokaż wyniki". The label does not show when the deck runs out before the last turn (the TV does not know the deck size).
- "Następny" that ends the game pauses the speaker.
- After the end, no turn action works (`not-playing`). A player who joins after the end waits like in the lobby.

## Ranking and tie-break

- Ranking: most cards, then more tokens. Equal on both share a place (1, 1, 3). Removed players are not listed. Late players who never played are listed with a "Dołączył po starcie" tag.
- Tie-break ("Dogrywka"): at the end of a round with the target reached, the leaders are compared (cards, then tokens). One leader ends the game. Two or more equal leaders: only they take turns (`table.tieBreak`; `moveTo` skips the others). After each tie-break round the check runs again, and a player who fell behind drops out. Steals and token spending work as before.
- The TV header says "Dogrywka: names", the phone "Dogrywka", instead of "Ostatnia runda". "Pokaż wyniki" is not shown during a tie-break. "Następny" names the next tied player.
- Empty deck in the middle of a tie-break round: the tied leaders share 1st place. At the end of a round the scores decide, and a tie stays shared.
- Ties below 1st place keep the shared place, with no extra turns.
- A removed player leaves `tieBreak`. One undo goes back across the start of a tie-break.
- On the last turn of the last round the TV button says "Pokaż wyniki" even when a tie then starts (the server cannot tell before the reveal is judged).

## End screens

- TV (`Host-End`): the winner on a gold card ("Złota płyta": a record slides out of its sleeve and spins, the name as a gold neon sign, "wygrywa" with cards, hits, steals). Rows 2 and 3 get small cards. The record colour follows the real place (`medalOf`), so 1, 1, 3 gives gold, gold, bronze. The first card says "wygrywa" also for a shared 1st place. "LISTA PRZEBOJÓW": place, avatar, one bar per card in its year colour, the card count, and columns "Trafione", "Kradzieże", "Żetony". The list scrolls. The header says "Ostatnia piosenka: ...".
- Phone (`Phone-End`): a hero card with a record by the real place (tag "Złota / Srebrna / Brązowa płyta", or "Twoja płyta" as a black record below 3rd), the tokens and cards tiles, "Lista przebojów" with every player, and floating notes (18 / 11 / 6 for places 1-3, none below).
- "Zagraj jeszcze raz" (with a confirmation) goes back to the lobby with the same players (also hand-added), the same target, editions and settings. Tokens, cards and stats start again, `removed` is cleared. The host presses Start again.
- "Cofnij ruch" on the end screen can undo the "Następny" that ended the game.
- With reduced motion everything shows at once and still.

## Design

Boards: `Host-End`, `Phone-End` (`Phone-End-Winner`, `-Second`, `-Third`), `Review-Record-Options`.

Differences from the canvas:
- The header says "Ostatnia piosenka: ..." (the canvas has the genitive of the name).
- The canvas "Zmień ustawienia" is merged into "Zagraj jeszcze raz": the lobby is the settings screen.
- The winner name sign is gold and the list heading pink: decoration, not states (the colour role rules are for states).
- "Twoja płyta" is a black record (the canvas draws the player's colour).
- The sign size follows the name length (24-58 px, `nameSignSize`). The record is 190 px below 800 px screen height and 340 px from 1000 px. Below 1400 px the heading sign gets its own line. The screen is at most 1440 px wide.
- The hit list has three columns with their own heads (one column wrapped).
- The phone list is capped at half the screen height and scrolls inside.

## Code

- `src/server/game/ending.ts` - `rankPlayers`, `leadersOf`, `targetReached`, `endGame`, `setTarget`, `restart`.
- `src/shared/ranking.ts` - `rankByScore`, `sameScore`: the one ranking rule (also used by the TV list).
- `src/server/game/turn.ts` - `nextTable`, `next`, `tieShare` (the end check at the wrap).
- `src/frontend/host/game/HostEnd.tsx`, `EndWinner.tsx`, `EndChart.tsx`, `endScreen.ts`; `src/frontend/phone/PhoneEnd.tsx`; `src/frontend/shared/medal.ts`.

## Decisions and limits

- The phase `ended` keeps `table` for the end screen. `state.result` holds the standings.
- A failed save of the target slider is silent. The next view shows the saved value only after a reload.
- `stats.right` counts own turns with a right gap.

## Tests

- Jest: `server/game/ending.test.ts`, `views.test.ts`, `hostActions.test.ts`, `gameRoutes.test.ts`, `frontend/host/game/endScreen.test.ts`, `frontend/phone/PhoneEnd.test.tsx`, `frontend/shared/medal.test.ts`, `simulation/removalEnd.test.ts`.
- e2e: `party-end.spec.ts` (the whole game to the end screen), `end-screens.spec.ts` (made-up views: shared places, many players, long names, reduced motion, 320 and 393 px).
