# Simulation and party tests

How to run the simulator and the e2e tests: the test rules in [AGENTS.md](../../AGENTS.md).

## What it does

- `src/simulation/` plays random games through the real HTTP API in Jest, with a fake speaker and no browser. It checks the rules after every move. It finds bugs that come from combinations of moves that nobody wrote a test for.
- The random games run with a fixed seed. The "fair" games play rare cases on purpose: tie-break, token cap, the end of the game, "play again".
- Not checked: a leak that only the HTTP or SSE layer adds, the routes `end-steal`, `settings`, `seek`, `replay`, `retry`, and song edits during a game.

## Decisions and limits

- The clock moves only by a simulator move (`../architecture.md`). No real timer fires: `CLOCK_MS` and the steal window are far longer than any run.
- A failure of the random games prints `SIM_SEED`, `SIM_PATH` and `SIM_REPLAY`. A failure of the fair games prints the `fast-check` report, with no replay path.
- More games: `SIM_SEED=123 SIM_RUNS=500 pnpm exec jest src/simulation`. Replay a failure: `SIM_SEED=<seed> SIM_PATH=<path> SIM_REPLAY=<replayPath> pnpm exec jest src/simulation`. A replay or a short run skips the coverage minimums.
- The coverage minimums of the random run are only for cases that a move is built to reach, so other seeds pass too (check seeds 540 to 545 after a change of the moves). Rare cases that no move drives are covered by the fair games. A run whose moves are all refused checks nothing, so the test fails when a move kind is never accepted. `resume` is not on the list: a pause over other moves is rare on purpose, and `pauseBreak` and the fair steps resume a game.
- The rules (`endRules.ts`, `playerRules.ts`, `reveals.ts`, the clocks of `pauseRules.ts`, the undo stack of `undoRules.ts`) are written again and read the stored game. They do not call the game's own code, so a rule is never checked with itself.
- Random game set-up (`gameSetupArb`): often 2 or 3 players, so each gets many turns and tokens reach the cap. A third of the games get phoneless players, and the game has 10 players at most. Small targets are common, because a game of 150 moves seldom reaches a big one. The small deck has 10 songs, so it holds 8 players at most. `appSeed` is not shrunk: another seed deals other cards, so the same moves would play another game. The moves are drawn first, so the shrinker works on them while the set-up is still the one that failed. `size: 'max'` gives enough moves for a small deck to run out. A run stops before the test timeout (`SHRINK_SHARE`), so the failure report still comes.
- Test songs: generated, with padded numbers (`Song-0005`, `Song-0050`), so no title or artist is part of another one and a leak check can search the bare text. Decks with only Spotify links get their data from the fake Spotify. Some of their tracks cannot be played (the card is dropped), and some fail once (a short outage: the card must stay in the game).
- Time: `Sim.clockRunsOut` and `passTime` move the clock and call `timer.sync()`. The app's timer fires on a 0 ms timeout and works in memory, so the simulator waits one such timeout (`letTimerFire`) and the timer is done. `settle` waits the same way, then for the deck loader.
- Cost of a move: the game is read once after a move, and that read is the "before" of the next move (`latestGame`). A refused move is proved unchanged, so the rules are not run again. A fresh document is read each time: the app's own document caches. A response body is always read: an unread `undici` body keeps its connection open.
- Quick moves (`move(..., true)`) check the rules on the game but do not read the views: the leak check reads them at the next full check, and also when the turn, the pause, the seats or the hidden songs changed, and after each undo (it rebuilds the game from a copy). The costly rules run on every 4th step and the last one of `fairRun`, and every 6th step of a fair game.
- Rare moves: random moves seldom reach a window with a thief (`windowRemoval`, `thiefRun`), a token on a seat without a phone (`hostTrade`), a game with nobody left (`everybodyLeaves`), a turn in the title step or a thief who picks (`pauseAtMove`), a phone with a case on it at a clock end (`clockCase`), or a player with 3 tokens in the gap pick (`activeTrade`). Named moves bring the game there with fair steps. The ask step made these cases too rare for random moves, so `toGuessing` brings the turn to the guessing first.
- The pause moves are one slot of the many in a game: a paused game refuses every phone move, so long pauses and many host moves would leave too few turns for the games to end. A short pause is one move (`pauseBreak`: pause, time passes up to an hour, phone moves all refused, resume). A pause over other moves is rare.
- No early song (simulator): `noSongBeforeReveal` remembers the song in play and the songs that left without a reveal, because the game does not store a song that left. An undo takes the game back, so the memory keeps a `history` of snapshots. A skipped song that an undo brings back is the song in play again, and an undone reveal hides its song again. The lobby after "play again" clears the memory.
- Undo checks: the snapshot of a game before an undone move is compared without the undo steps, the pause and the deadlines of the turn (they start again, and `undoRestores` checks them). A deck with only Spotify links loads cards in the background, so the cards to come are compared as a queue. `CLEARING_MOVES` are the moves that clear the undo steps for good: a phone cannot leave by itself, so only the host's removal counts. The window of the undone turn starts again with its full time, and a thief who picks keeps it frozen as it was.
- Removal rules: the thief who picked or who is picking has paid for a steal that will not be played, and gets the token back when the active player goes. A thief who ran out of time does not. The cards of a removed player and the open card go to the discard pile after the cards that were there.
- Host moves and a stale `turnId`: `stopAutoNext` and the new-song moves send an old id or no turn on purpose. "Zatrzymaj" with an old id or no running game is a no-op success, and a turn that is not revealed is refused (`host-controls.md`). A skip has no host route, so a seat without a phone cannot skip. With nobody at the table "Następny" waits for a player, unless the deck is empty (that ends the game). With nobody and a tie-break round no rule says what is right, so `next` sends nothing. With no card left for a start card no player can join, so the host ends the game ("Zakończ grę").
- Fair-game bounds: a fair game ends in the turns that follow from the rules (`turnsOfFairGame`). A turn takes 4 steps at most (lock-in, the window, a verdict, "Następny"), and more means the game is stuck. A right answer at 5 tokens gives no token: the first seat of a `target` game wins 4 verdicts in a row, and the test checks it (`capCounts`). The end of each fair game is taken back and comes again with the same ranking.
- Reveal rule test (`reveals.test.ts`): two seats without a phone, so one may be the active player and the other keeps the window open after the pick. Some first cards fit every gap, so no wrong lock-in is possible and that case is skipped.

## Party tests (e2e)

- Three party specs each play one part of one game with a host and three phones (fake speaker). One game in one test took more than the WebKit 180 s, so it is split.
- No early song: every `view` event and JSON answer of the host and phones is recorded. Before each reveal, the test fails when the list holds the title, the Spotify id or the cover URL of the running song. A check on the revealed song of turn 1 proves that the check can fail.
- Test seams (e2e only): see `e2e/server.ts` and `../architecture.md`. `clockMs` makes every turn clock 600 s, so none runs out by itself.
- Each e2e test has its own game (a tenant with an in-memory store). The fixture decks give a deck of 13 cards, too few for a long game, so the end spec ends it by the target.
- Device tags: see the e2e rules in `AGENTS.md`.

## Code

- `src/simulation/harness.ts` - `Sim`, one per game. `allInvariants.ts` - the checks.
- `e2e/partyTable.ts` - the lobby set-up of the party specs.
