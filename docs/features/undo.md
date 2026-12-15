# Undo ("Cofnij ruch")

## What it does

- The host takes back the last move. It asks first and names the move ("Cofnąć: ...?"). It can be pressed again for earlier moves. At most 20 steps (`UNDO_LIMIT`).
- Moves that can be undone: TAK or NIE to the ask step, lock-in (with the window or reveal it opens), reveal (a clock that closed a window), host verdict, skip, trade, steal (the press, the pick, the timeout), pass ("Nie kradnę"), "Następny" (also the automatic one), "Pomiń piosenkę" (disable), "Powtórz turę" (repeat).
- Not undoable: pause and resume, add or remove a player, late join, settings, a tap on a gap (select) and a confirmed gap, the host's stop of the auto-advance.
- Disabled while the game is paused (`paused`): "Wznów" would resume the old song.
- The button is on the host footer and on the end screen. It is disabled when the stack is empty.

## Restore rules

- Seats, `removed`, the lobby target and `table.paused` keep what is now. Removing a player and every join clear the stack, so a removed player never comes back and a new player never vanishes. Start and "Zagraj jeszcze raz" clear it too.
- A restored steal window, thief clock or turn clock gets its full length again, not the time left at the snapshot. A restored turn gets `clock: null`, then `settleClock`.
- A restored turn after a lock-in goes back to the title step with the full time. An undone "Następny" brings the reveal back with a full auto-advance countdown.
- The trade notice keeps the current `lastTrade`, so the TV does not announce it again.
- Undoing "Pomiń piosenkę" removes the song from the disabled list.
- Music after an undo: the restored song plays from the start (half volume or guess volume while guessing or stealing, host volume when revealed). A revealed turn of the song that already plays only runs the reveal effect.
- The host sends `depth` with the move. A changed stack (a phone or the timer moved on) is refused (`stale-undo`).

## Design

Board: `UI-SongControls` (the undo button is in the footer, first of the right group).

## Code

- `src/server/game/undo.ts` - `recordUndo(before, move, playerId, after)`, `undoLast`, `nextUndo`, `keepDrawn`. The routes and `clockTimer.ts` wrap their change with `recordUndo`. A move that changed nothing adds no step.
- `src/server/game/state.ts` - `GameState.undo`: steps `{ move, player, snapshot, drawn }`.
- `POST /api/host/game/undo` in `src/server/game/gameRoutes.ts`.
- `src/frontend/host/UndoButton.tsx`.

## Decisions and limits

- The stack is in the kv document `game`, so a restart keeps it. A snapshot holds the game just before the move, without the deck. `drawn` holds the cards the move took from the top of the deck, so an undo puts them back and the document stays small.
- A song that Spotify could not play and the game swapped after the move is not put back in the deck by an undo.
- After an undo of a lock-in, every screen already knows the song. The turn opens again with the same song.

## Tests

- Jest: `server/game/undo.test.ts`, `undoRoutes.test.ts`, `simulation/` (undo moves and rules).
- e2e: `undo.spec.ts`, `party.spec.ts`.
