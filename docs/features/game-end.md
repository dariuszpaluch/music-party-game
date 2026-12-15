# Game end

## What it does

- The target ("Cel: liczba kart", 5-15, default 10) is set in the lobby, copied to the game at the start and cannot change after it (`already-started`).
- The game ends when "Następny" is pressed at the end of a round (the order wraps to its first seat) and a player has at least the target number of cards. Everyone then had the same number of turns. Steals and trades count the same: only the cards at the wrap matter.
- An empty deck ends the game at "Następny", even in the middle of a round. Removing the active player follows the same rules.
- After someone reaches the target, the TV and the phones show "Ostatnia runda". On the last turn the button says "Pokaż wyniki". The label does not show when the deck runs out before the last turn (the TV does not know the deck size).
- After the end, no turn action works (`not-playing`). A player who joins after the end waits like in the lobby.

## Ranking and tie-break

- Ranking: most cards, then more tokens. Equal on both share a place (1, 1, 3), and the medal follows the real place. Removed players are not listed. On the TV end chart, a late player who is still waiting gets the tag "Dołączenie po starcie".
- Tie-break ("Dogrywka"): at the end of a round with the target reached, the leaders are compared (cards, then tokens). One leader ends the game. Two or more equal leaders: only they take turns. After each tie-break round the check runs again, and a player who fell behind drops out. Steals and token spending work as before.
- During a tie-break the screens say "Dogrywka" instead of "Ostatnia runda", and "Pokaż wyniki" is not shown.
- Empty deck in the middle of a tie-break round: the tied leaders share 1st place. Ties below 1st place keep the shared place, with no extra turns.
- A removed player leaves the tie-break. One undo goes back across the start of a tie-break.
- On the last turn of the last round the button says "Pokaż wyniki" even when a tie then starts (the server cannot tell before the reveal is judged).
- "Zagraj jeszcze raz" (with a confirmation) goes back to the lobby with the same players (also hand-added), target, editions and settings. Tokens, cards and stats start again, `removed` is cleared.

## Design

Boards: `Host-End`, `Phone-End` (`Phone-End-Winner`, `-Second`, `-Third`), `Review-Record-Options`.

Differences from the canvas:
- The header says "Ostatnia piosenka: ..." (the canvas has the genitive of the name).
- The canvas "Zmień ustawienia" is merged into "Zagraj jeszcze raz".
- The winner name sign is gold and the list heading pink: decoration, not states.
- "Twoja płyta" (a player below 3rd place) is a black record (the canvas draws the player's colour).

## Code

- `src/server/game/ending.ts` - the end check, the ranking, `restart`. `src/shared/ranking.ts` - the one ranking rule (also used by the TV list).
- `src/frontend/host/game/HostEnd.tsx`, `src/frontend/phone/PhoneEnd.tsx`.

## Decisions and limits

- The phase `ended` keeps `table` for the end screen. `state.result` holds the standings.
- `stats.right` counts own turns with a right gap.
- A failed save of the target slider is silent.
- "Następny" that ends the game pauses the speaker. "Cofnij ruch" on the end screen can undo it.
