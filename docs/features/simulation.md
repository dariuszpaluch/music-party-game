# Simulation and party tests

How to run the simulator: [docs/e2e-testing.md](../../../../docs/e2e-testing.md#the-game-simulator-music-party).

## What it does

- `src/simulation/` plays random games through the real HTTP API in Jest, with a fake speaker and no browser. It checks the rules after every move. It finds bugs that come from combinations of moves that nobody wrote a test for.
- The random games run with a fixed seed. The "fair" games play rare cases on purpose: tie-break, token cap, the end of the game, "play again".
- Not checked: a leak that only the HTTP or SSE layer adds, the routes `end-steal`, `settings`, `seek`, `replay`, `retry`, and song edits during a game.

## Decisions and limits

- The game clock moves only by a simulator move. No real timer fires: `CLOCK_MS` and the steal window are far longer than any run.
- A failure of the random games prints `SIM_SEED`, `SIM_PATH` and `SIM_REPLAY`. A failure of the fair games prints the `fast-check` report, with no replay path.

## Party tests (e2e)

- Three party specs each play one part of one game with a host and three phones (fake speaker). One game in one test took more than the WebKit 180 s, so it is split.
- No early song: every `view` event and JSON answer of the host and phones is recorded. Before each reveal, the test fails when the list holds the title, the Spotify id or the cover URL of the running song. A check on the revealed song of turn 1 proves that the check can fail.
- Test seams (e2e only): see `e2e/server.ts` and `../architecture.md`. `clockMs` makes every turn clock 600 s, so none runs out by itself.
- Each e2e test has its own game (a tenant with an in-memory store). The fixture decks give a deck of 13 cards, too few for a long game, so the end spec ends it by the target.
- Device tags: see the root `docs/e2e-testing.md`.

## Code

- `src/simulation/harness.ts` - `Sim`, one per game. `allInvariants.ts` - the checks. `leaks.ts` - the leak rule.
- `e2e/partyTable.ts` - the lobby set-up of the party specs.
