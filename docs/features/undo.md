# Undo ("Cofnij ruch")

## What it does

- The host takes back the last move. It asks first and names the move ("Cofnąć: ...?"). It can be pressed again for earlier moves. At most 20 steps (`UNDO_LIMIT`).
- Moves that can be undone: TAK or NIE to the ask step, the Answer (with the window or reveal it opens), reveal (a clock that closed a window), host verdict, skip, trade, steal (the press, the Confirmed selection, the timeout), pass ("Nie kradnę"), "Następny" (Next, also the Auto-advance), "Wyłącz piosenkę" (Omit song), "Powtórz turę" (Repeat turn). The `Move` names are in `MOVES` (`src/shared/game.ts`).
- Not undoable: pause and resume, add or remove a player, a join in a running game, settings, a Selection and a Confirmed selection, the host's stop of the Auto-advance, Replay song.
- Disabled while the game is paused (`paused`): "Wznów" would resume the old song.

## Restore rules

- The players, `removed`, the lobby target and `table.paused` keep what is now. Removing a player and every join clear the stack, so a removed player never comes back and a new player never vanishes. Start and End game clear it too.
- A restored steal window, thief clock or turn clock gets its full length again, not the time left at the snapshot.
- A restored turn after an Answer goes back to the Answer step with the full time. An undone "Następny" brings the reveal back with a full Auto-advance countdown.
- An edit of a Song stays after an Undo: the Card that comes back into the Turn or into the Deck has the new title, artist and year. A Card that stays on a Timeline and a Dropped card keep the old data.
- A Song that the host switches off in the Song list does not come back into the Deck with an Undo, also when the host switched it on again before the Undo. When it was the Card of the undone Turn, it comes back into that Turn.
- Undoing Omit song brings its Card back into the Turn and switches the Song on again.
- Music after an undo: the restored song plays from the start (the Quiet volume in the placing or the stealing step, the Reveal volume when revealed). With the same song, a Turn that is no longer revealed goes back to the Quiet volume. `musicEffect.ts` chooses this, as for every change.
- When the same song goes on, its Music problem and its length stay as they are now: an old problem does not come back over a song that plays, and a new one does not go away.
- The host sends `depth` with the move (guard: `../architecture.md`, Invariants).

## Design

Board: `UI-SongControls`.

## Code

- `src/server/game/undo.ts` - `recordUndo`, `undoLast`.
- `src/server/game/cardsInPlay.ts` - `editCard` and `removeFromDeck` change the Cards also in the undo steps.
- `src/server/game/move.ts` - `playRule` names the undo step of each Move kind (`undo: null`: not undoable). The table test in `move.test.ts` checks it.

## Decisions and limits

- The stack is in the kv document `game`, so a server restart keeps it. A snapshot leaves out the Deck: an undo step holds only the cards the move drew, so the document stays small.
- A game saved with the old move names loads with the new ones: `answer` for a Verdict, `disable` and `repeat` become `verdict`, `omit-song` and `repeat-turn` (step 6 of the old-data reader), and the old name of the Answer move becomes `answer` (step 9).
- When the game swapped a Song that Spotify could not play after the move, the undo puts back both Cards: the one that did not play and the one that replaced it (`keepDrawn`).
- After an undo of an Answer, every screen already knows the song. The turn opens again with the same song.
- A restored turn leaves `upcoming` as it is now: the deck loader moved those ids on since the snapshot, and the old list would load them twice.
- A thief who is still selecting keeps the steal window frozen after an undo: the steal clock runs on after the Confirmed selection.
