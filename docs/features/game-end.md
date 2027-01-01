# Game end

## What it does

- The target ("Cel: liczba kart", 5-20, default 10) is set in the lobby, copied to the game at the start and cannot change after it (`already-started`).
- The game ends when "Następny" is pressed at the end of a round (the order wraps to its first player) and a player has at least the target number of cards. Everyone then had the same number of turns. Steals and trades count the same: only the cards at the wrap matter.
- An empty deck ends the game at "Następny", even in the middle of a round. Removing the active player follows the same rules.
- After someone reaches the target, the TV and the phones show "Ostatnia runda".
- After the reveal, the "Następny" button says what it does: "Następny: <name>", or "Pokaż wyniki" when it ends the game (the last turn of the last round, or an empty deck). The server works it out with `whoComesNext`, the rule that "Następny" runs before it draws a Card, and sends it as `next` in the TV view. A card that still loads counts as a card of the Deck, because "Następny" waits for it. A Tie-break that starts names its first tied player.
- After the end, no turn action works (`not-playing`). A player who joins after the end waits like in the lobby.

## Ranking and tie-break

- Ranking: most cards, then more tokens. Equal on both share a place (1, 1, 3), and the medal follows the real place. Removed players are not listed. On the TV end chart, a player with a Turn skip gets the tag "Dołączenie po starcie".
- Tie-break ("Dogrywka"): at the end of a round with the target reached, the leaders are compared (cards, then tokens). One leader ends the game. Two or more equal leaders: only they take turns. After each tie-break round the check runs again, and a player who fell behind drops out. Only the tied leaders can steal (`steal.md`). Other token spending works as before.
- During a tie-break the screens say "Dogrywka" instead of "Ostatnia runda".
- Empty deck in the middle of a tie-break round: the tied leaders share 1st place. Ties below 1st place keep the shared place, with no extra turns.
- A removed player is no longer in the tie-break. It goes on while one tied leader is left. When the last tied leader is removed, the tie-break ends and the game goes on by the normal rules to the target. The current round is finished from the place of the removed player, so a player who is earlier in the order gets no turn in that round. With nobody at the table the game waits for a new player (`host-controls.md`), and "Następny" is refused with `no-players`. One undo goes back across the start of a tie-break.
- End game ("Zakończ grę" on the end screen of the TV or in the Host sheet of the Phone host, with a confirmation) goes back to the lobby with the same players (also Phoneless players), target, Collections and settings. Tokens, cards and stats start from zero, `removed` is cleared.

## Design

Design notes:
- The header says "Ostatnia piosenka: ..." (not the genitive of the name).
- There is no separate "Zmień ustawienia" button: it is merged into "Zakończ grę".
- The end screen button says "Zakończ grę" (End game), also where a board still says "Zagraj jeszcze raz".
- The winner name sign is gold and the list heading pink: decoration, not states.
- "Twoja płyta" (a player below 3rd place) is a black record (not the player's colour).

## Code

- `src/server/game/ending.ts` - the end check, the ranking, `finishGame` (the game is over), `endGame` (End game). `src/shared/ranking.ts` - the one ranking rule (also used by the TV list). `startNextTurn` (`nextTurn.ts`) decides when the game ends or a Tie-break starts.

## Decisions and limits

- The phase `ended` keeps `table` for the end screen. `state.result` holds the standings.
- While the host's verdict is open, the label uses the Tokens of now. A token from the verdict can break a tie, so the label can change after the verdict.
- `stats.right` counts own turns with a right Position.
- "Następny" that ends the game pauses the speaker and starts the Background music (`music.md`). "Cofnij ruch" on the end screen can undo it.
- `PhoneEnd` floats notes by medal (`NOTES`): the more, the better the place, and none below 3rd. The colour of the record follows the real place, so a shared place gets the same record. A player who joined after the end has no place and no cards in this game, and the screen shows no medal. The card of the player says the place one time, in the title: "Wygrywasz!" for 1st, also shared, and "2. miejsce" and so on for the rest. On a phone narrower than 360 px the title and the letter spacing of the tag are smaller, so each stays on one line inside the card. The bars of the "Karty" tile are equal (`ui.md`). The title heading carries the accessible name; its letters are `aria-hidden`.
- `TvEnd` has one "Zakończ grę" button (`ranking-end-game`): it goes back to the lobby, where the settings are, with the same players. It is the same End game as "Zakończ grę" in the settings (`POST /api/host/game/end-game`).
- The phone of the Phone host opens the Host sheet 5 s after the end, with "Cofnij ruch" and "Zakończ grę" (`host-controls.md`). The phones of the other players show only the result.
