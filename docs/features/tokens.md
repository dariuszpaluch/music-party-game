# Tokens

## What it does

- Each player starts with 2 tokens and never holds more than 5 (`START_TOKENS`, `MAX_TOKENS`). A token is never given above the cap.
- Ways to get a token: a right typed answer, or a host verdict "+1 żeton" (see `turn.md`).
- Ways to spend tokens (costs: `SKIP_COST`, `TRADE_COST`, `STEAL_COST`):
  - Skip ("Pomiń", 1): only the active player, in the gap pick. The song goes to the discard pile, the same player gets the next card, no gap, no answer. The new song plays from the start position at the guess volume.
  - Trade ("Wymień", 3): any player, any time of a running game (not paused). The top card of the deck goes into the right place of the timeline. No guessing.
  - Steal (1): other players, in the steal window (`steal.md`).
- A refused action costs nothing.
- A trade shows a notice on the TV for 7 s.
- A skip clears the picked gap and the typed answer. A trade during the gap pick clears the gap, because the timeline changed.
- A trade by the active player after the lock-in is refused (`locked-in`): it would shift the locked gap. Other players may trade in the steal window.
- A trade that reaches the target counts at the end of the round (see `game-end.md`).
- The player's own skip does not touch the list of disabled songs. The host's "Pomiń piosenkę" does (see `host-controls.md`).

## Design

Boards: `UI-Tokens`, `DS-Tokens`, `UI-SkipButton`, `Phone-Mini-A-exch`, `Phone-Mini-A-pick`.

Tokens are drawn as LED records. Differences from the canvas: at 5 tokens the "+1 żeton" hint is not shown on the phone.

## Code

- `src/server/game/spend.ts` - `skip` and `trade`. The song of a turn is never in the deck, so a trade cannot take it.
- `src/server/game/turn.ts` - `judgeAnswer`: the verdict and the token move.

## Decisions and limits

- Players added by the host (no phone) trade and steal through the host (see `no-phone-mode.md`).
- The last trade is saved as `table.lastTrade` (a face-up card carries no Spotify id).
