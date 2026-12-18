# Undo ("Cofnij ruch")

## What it does

- The host takes back the last move. It asks first and names the move ("Cofnąć: ...?"). It can be pressed again for earlier moves. At most 20 steps (`UNDO_LIMIT`).
- Moves that can be undone: TAK or NIE to the ask step, lock-in (with the window or reveal it opens), reveal (a clock that closed a window), host verdict, skip, trade, steal (the press, the pick, the timeout), pass ("Nie kradnę"), "Następny" (also the automatic one), "Pomiń piosenkę" (disable), "Powtórz turę" (repeat).
- Not undoable: pause and resume, add or remove a player, a join in a running game, settings, a tap on a gap (select) and a confirmed gap, the host's stop of the auto-advance.
- Disabled while the game is paused (`paused`): "Wznów" would resume the old song.

## Restore rules

- The players, `removed`, the lobby target and `table.paused` keep what is now. Removing a player and every join clear the stack, so a removed player never comes back and a new player never vanishes. Start and "Zagraj jeszcze raz" clear it too.
- A restored steal window, thief clock or turn clock gets its full length again, not the time left at the snapshot.
- A restored turn after a lock-in goes back to the Answer step with the full time. An undone "Następny" brings the reveal back with a full auto-advance countdown.
- Undoing "Pomiń piosenkę" removes the song from the disabled list.
- Music after an undo: the restored song plays from the start (the Quiet volume in the placing or the stealing step, the Reveal volume when revealed). A revealed turn of the song that already plays only runs the reveal effect.
- The host sends `depth` with the move (guard: `../architecture.md`, Invariants).

## Design

Board: `UI-SongControls`.

## Code

- `src/server/game/undo.ts` - `recordUndo`, `undoLast`.

## Decisions and limits

- The stack is in the kv document `game`, so a restart keeps it. A snapshot leaves out the deck. It holds only the cards the move drew, so the document stays small.
- A song that Spotify could not play and the game swapped after the move is not put back in the deck by an undo.
- After an undo of a lock-in, every screen already knows the song. The turn opens again with the same song.
- A restored turn leaves `upcoming` as it is now: the deck loader moved those ids on since the snapshot, and the old list would load them twice.
- A thief who is still picking keeps the steal window frozen after an undo: the steal clock runs on after the pick.
