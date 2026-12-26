# Tokens

## What it does

- Each player starts with 2 tokens and never holds more than 5 (`START_TOKENS`, `MAX_TOKENS`). A token is never given above the cap.
- Ways to get a token: a right typed answer, or a host verdict "+1 żeton", also after "Nie" or NIE (see `turn.md`).
- A click on "+1 żeton" counts also while another host action runs. A second click gives no second token. When the Verdict comes too late, after "Następny", the player gets no token and the host sees why (`host-controls.md`).
- Ways to spend tokens (costs: `SKIP_COST`, `TRADE_COST`, `STEAL_COST`):
  - Skip ("Pomiń", 1): only the active player, in the Selection. The card of the turn is a Dropped card, the same player gets the next card, no Position, no answer. The new song plays from the start position at the Quiet volume.
  - Trade ("Wymień", 3): any player of a running game (not paused). The active player can trade only after the reveal of their Turn, the others in every step. The top card of the Deck goes into the right Position on the timeline. No Position to choose and no answer.
  - Steal (1): other players, in the steal window (`steal.md`).
- A refused action costs nothing.
- A trade shows a notice on the TV for 7 s, also over the reveal show when the trade ended the steal window.
- A skip clears the Selection and the typed answer.
- A trade by the active player before the reveal is refused (`not-revealed`): the new card would shift the Position on their timeline. A trade never changes the Turn, with one exception: a trade that leaves nobody who can steal ends the steal window (`steal.md`).
- A trade that reaches the target counts at the end of the round (see `game-end.md`).
- The player's own skip does not touch the Switched-off songs. The host's "Pomiń i wyłącz piosenkę" (Omit song) does, and it gives back the Tokens that the song cost (see `host-controls.md`).

## Design

Tokens are drawn as LED records. Design note: at 5 tokens the "+1 żeton" hint is not shown on the phone.

On the phone, Skip and "Zatwierdź" share one row: Skip takes 30% on the left, "Zatwierdź" 70%. The Skip button shows "Pomiń" and one Token, and a screen reader reads "Pomiń piosenkę za 1 żeton". It has no side space, so the text and the Token stay on one line on a narrow phone. Skip still asks "Pominąć piosenkę?" first. Design note: canvas F5 keeps Skip under "Zatwierdź"; the Feedback 2 decision moved it next to it, so a player does not hit it by mistake.

## Code

- `src/server/game/spendRules.ts` - `spendRefusal`: who may Skip, Trade or Steal now, and the refusal code when not. The rules and the views both use it, so a screen shows a button only when the Move is not refused.
- `src/server/game/spend.ts` - `skip` and `trade`. The song of a turn is never in the deck, so a trade cannot take it.
- `src/server/game/turn.ts` - `judgeAnswer`: the verdict and the token move.

## Decisions and limits

- Phoneless players trade and steal through the host (see `phoneless-players.md`).
- The phone shows "Wymień" whenever the view says `canTrade`. The active player sees it under the result of their Turn, also while the Answer waits for a Verdict.
- With an empty Deck the view allows no Skip and no Trade. A card that still loads (`upcoming`) counts as a card of the Deck: the Skip or Trade waits until the app loads it (`deckIsEmpty`). When Spotify keeps failing, it is refused with `spotify-failed` and costs no Token.
- The last trade is saved as `table.lastTrade` (a face-up card carries no Spotify id).
