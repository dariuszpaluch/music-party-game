# Simulation and party tests

How to run the simulator: [docs/e2e-testing.md](../../../../docs/e2e-testing.md#the-game-simulator-music-party).

## What it does

- `src/simulation/` plays random games through the real HTTP API in Jest, with a fake speaker and no browser. It checks the rules after every move. It finds bugs that come from combinations of moves that nobody wrote a test for.
- `simulation.test.ts` plays 36 random games (`fast-check`, fixed seed 540, up to 150 moves each) and the "fair" games. The fair games play rare cases on purpose: tie-break, token cap, the end of the game, "play again".
- Moves: turn, steal, skip, trade, the host's verdict, pause, repeat turn, disable song, undo, no-phone players, late and removed players, ask answers, pass, a clock that runs out.
- Checked after every move: cards, tokens, steals, which clock runs, pause (keeps its time), undo, players, the end of the game (also a removal that ends it), and that no phone or TV view holds a song before its reveal.
- Not checked: a leak that only the HTTP or SSE layer adds, the routes `end-steal`, `settings`, `seek`, `replay`, `retry`, and song edits during a game.

## Decisions and limits

- The game clock moves only by a simulator move. No real timer fires: `CLOCK_MS` and the steal window are far longer than any run.
- A failure of the random games prints `SIM_SEED`, `SIM_PATH` and `SIM_REPLAY`. A failure of the fair games prints the `fast-check` report, with no replay path.
- The default seed is 540. A time limit of 115 s protects the random games (about 2.8 times the CI time of the run).
- Phone views are read only when the turn, the pause or the seats change.
- A thief the host removed never gets the card. The leak rule searches the bare title (test songs are `Song-0005`).
- A past bug found by it: when the host removed the last player, the game started a clock for nobody.

## Party tests (e2e)

- Three party specs each play one part of one game with a host and three phones (fake speaker). They share `e2e/partyTable.ts` (lobby by the join address, decks, target 5, Start): `party.spec.ts` (start, pause, players window, Wi-Fi loss, answer, undo, skip, wrong gap, steal), `party-steal.spec.ts` (TV reload, steal with the wrong gap), `party-end.spec.ts` (lobby to the end screen, a trade for the 5th card, "Zagraj jeszcze raz"). One game in one test took more than the WebKit 180 s, so it is split.
- No early song: every `view` event and JSON answer of the host and phones is recorded. Before each reveal, the test fails when the list holds the title, the Spotify id or the cover URL of the running song. A check on the revealed song of turn 1 proves that the check can fail.
- Test seams (e2e only): `seed` (fixed deck and turn order), `covers`, a steal window a test changes in the middle of a game (`POST /__e2e/steal-ms`), `clockMs` (every turn clock 600 s, so none runs out by itself) and `party.endClock()` (`/__e2e/clock/end`) that moves the game clock to the deadline. `GET /__e2e/turn-card` returns the turn order, the track id, the cover URL and the cards on the timelines, so a test can type the right answer.
- Each e2e test has its own game: a tenant (`e2e-tenant` cookie) with an in-memory store (`e2e/server.ts`). The fixture decks give a deck of 13 cards, too few for a long game, so the end spec ends it by the target.
- Device tags: game tests (the guest is a phone) are `@phone-only` and run on `android`. Host-only tests are `@desktop-only`. `ios` runs two smoke tests tagged `@ios` (join, one turn). See the root `docs/e2e-testing.md`.
- The full game on a real iPhone, a real speaker and Spotify are owner checks.

## Code

- `src/simulation/harness.ts` - one `Sim` per game. `*Moves.ts` - moves. `*Rules.ts`, `invariants.ts`, `allInvariants.ts` - checks. `leaks.ts` - the leak rule. `fairGames.ts`.
- `e2e/partyTable.ts`, `table.ts`, `support.ts`, `server.ts`, `seed.ts`.

## Tests

- Jest: `simulation/simulation.test.ts`, `leaks.test.ts`, `reveals.test.ts`, `removalEnd.test.ts`.
- e2e: `party.spec.ts`, `party-steal.spec.ts`, `party-end.spec.ts`.
