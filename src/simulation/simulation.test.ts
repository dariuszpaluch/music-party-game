// The game simulator: many random games through the real API, the rules checked after every move (spec "Music Party
// Game Simulation"). CI runs the same games every time (fixed seed).
//
// More or new games locally:  SIM_SEED=123 SIM_RUNS=500 pnpm exec jest apps/music-party/src/simulation
// Replay a failure: the report prints the seed, the path and the replay path of the short move list; run
//   SIM_SEED=<seed> SIM_PATH=<path> SIM_REPLAY=<replayPath> pnpm exec jest apps/music-party/src/simulation
// It plays only that short game again.
import fc from 'fast-check';
import { rm } from 'fs/promises';

import { allInvariants } from './allInvariants';
import { endCounts, resetEndCounts } from './endRules';
import { fairGameKinds, fairGamesEndInKnownTurns } from './fairGames';
import { gameSetupArb, moveCounts, startSim, writeTestDecks } from './harness';
import { hostMoves, rareHostMoves, resetHostCounts } from './hostMoves';
import { pausedRefusals } from './pauseProbes';
import { pauseCounts, resumeCounts } from './pauseRules';
import { playerMoves } from './playerMoves';
import { playerCounts, resetPlayerCounts } from './playerRules';
import { revealCounts } from './reveals';
import { passCounts, stealMoves } from './stealMoves';
import { activeTradeCounts, rareTokenMoves, resetActiveTradeCounts, tokenMoves } from './tokenMoves';
import { capCounts } from './tokenRules';
import { clockCounts, hostPlayCounts, resetClockCounts, resetHostPlayCounts, turnMoves } from './turnMoves';
import { undoMoves, withUndo } from './undoMoves';
import { resetUndoCounts, undoCounts } from './undoRules';

// The ticket number was the first seed. A minimum of the random run (below) is only for a case that a move is built
// to reach, so other seeds pass too (check 540 to 545 after a change of the moves). Rare cases that no move drives
// are covered by the fair games, which play them on purpose.
const DEFAULT_SEED = 540;
const DEFAULT_RUNS = 36;
const MAX_MOVES = 150;
/** Of 10 runs of a move, how many are followed by an undo: the usual moves, and the rare ones (skip, trade, repeat, disable). */
const UNDO_SHARE = 2;
const UNDO_SHARE_RARE = 6;
const MS_PER_GAME = 4_000;
const SHRINK_SHARE = 0.8;
/** Games of each kind of fair games; the games are fast, but each has many steps. */
const FAIR_RUNS_PER_KIND = 2;
const FAIR_TIMEOUT_MS = 30_000;

const seed = Number(process.env.SIM_SEED ?? DEFAULT_SEED);
const runs = Number(process.env.SIM_RUNS ?? DEFAULT_RUNS);
const path = process.env.SIM_PATH;
const replayPath = process.env.SIM_REPLAY;
// The coverage minimums need the default run: a replay of one game or a short run has to stay free of them
const checksCoverage = path === undefined && replayPath === undefined && runs >= DEFAULT_RUNS;

/** How the games of this run ended (the moves are counted in `moveCounts`). */
const games = { played: 0, ended: 0, deckRanOut: 0 };
const BASIC_MOVES = ['select', 'pick', 'askYes', 'askNo', 'lock-in', 'next', 'clockRunsOut'];
const STEAL_MOVES = ['claim', 'pass', 'stealPick', 'stealWindowEnds', 'thiefClockRunsOut'];
const TOKEN_MOVES = ['skip', 'trade', 'verdict', 'playOn'];
const END_MOVES = ['fairStep'];
// The fair games play every game to its end and then "play again" (the random games reach it by chance)
const PLAY_AGAIN_MOVES = ['playAgain', 'startAgain'];
// Not here: `resume`. It needs a pause that lasts over other moves, which is rare on purpose; `pauseBreak` and the
// fair steps resume a game, pass time in a paused game and send it the phone moves too.
const UNDO_KINDS = ['undo'];
const PLAYER_MOVES = ['join', 'remove'];
// Moves that only ever ask for a refusal: the host plays for a phone, a removed phone sends a move
const REFUSED_MOVES = ['hostForPhone', 'removedPhone'];
const HOST_MOVES = ['pause', 'pauseLater', 'pauseBreak', 'timePasses', 'repeatTurn', 'disableSong', 'stopAutoNext'];

/** The names of the cases a run never met (the report shows which). */
const unseen = (counts: Record<string, number>): string[] =>
  Object.entries(counts)
    .filter(([, n]) => n === 0)
    .map(([name]) => name);

/** A run whose moves are all refused or never played checks nothing: the rules about it must not go quiet. */
const expectCoverage = (): void => {
  const idle = [
    ...BASIC_MOVES,
    ...STEAL_MOVES,
    ...TOKEN_MOVES,
    ...HOST_MOVES,
    ...END_MOVES,
    ...UNDO_KINDS,
    ...PLAYER_MOVES,
  ].filter((kind) => !moveCounts.get(kind)?.accepted);
  expect({ idle }).toEqual({ idle: [] });
  expect({ idle: REFUSED_MOVES.filter((kind) => !moveCounts.get(kind)?.refused) }).toEqual({ idle: [] });
  // A pass ended the steal window at once
  expect(passCounts.early).toBeGreaterThan(0);
  // The last thief pick (or its time-out) ended the window at once
  expect(passCounts.afterThief).toBeGreaterThan(0);
  // The host played the turn, a steal and a trade for players without a phone
  expect(unseen(hostPlayCounts)).toEqual([]);
  // The cases the player moves drive: the thief got the token back, nobody was left and a player was added, a late
  // player joined the order at a new round
  expect(unseen(playerCounts)).toEqual([]);
  // The gap-pick clock ran out with a gap selected and with none, the ask clock ran out, and the title clock with another
  // gap than the picked one
  expect(unseen(clockCounts)).toEqual([]);
  // The active player traded in the gap pick and in the title step
  expect(unseen(activeTradeCounts)).toEqual([]);
  // The card went to the active player, to a thief and to the discard pile after a window, and a wrong thief got none
  expect(unseen(revealCounts)).toEqual([]);
  // A pause and a resume changed the game in every step (`pauseAt` brings a turn to the title step and to a thief)
  expect(unseen(pauseCounts)).toEqual([]);
  expect(unseen(resumeCounts)).toEqual([]);
  // A paused game refused every kind of phone move that a running game would accept
  expect(unseen(pausedRefusals)).toEqual([]);
  // Every kind of move that the game can undo was undone and the game was as before; the game
  // refused an undo with nothing to undo, with another step than the top one and in a paused game
  expect(unseen(undoCounts.undone)).toEqual([]);
  expect(unseen(undoCounts.refused)).toEqual([]);
};

describe('game simulator', () => {
  let decksDir: string;
  beforeAll(async () => {
    decksDir = await writeTestDecks();
  });
  afterAll(() => rm(decksDir, { recursive: true, force: true }));
  beforeEach(() => {
    moveCounts.clear();
    Object.assign(revealCounts, { active: 0, thief: 0, discard: 0, wrongThief: 0 });
    capCounts.given = 0;
    passCounts.early = 0;
    passCounts.afterThief = 0;
    resetHostCounts();
    resetUndoCounts();
    resetEndCounts();
    resetPlayerCounts();
    resetHostPlayCounts();
    resetClockCounts();
    resetActiveTradeCounts();
    Object.assign(games, { played: 0, ended: 0, deckRanOut: 0 });
  });

  it(
    'keeps the rules after every move of random games',
    async () => {
      const property = fc.asyncProperty(
        // The moves first: fast-check shrinks them first, while the set-up is still the one that failed.
        // size 'max': the default size gives about 10 moves, too few for a small deck to run out
        fc.commands(
          [
            ...withUndo([...turnMoves, ...stealMoves], UNDO_SHARE),
            ...withUndo([...tokenMoves, ...hostMoves], UNDO_SHARE),
            // Skip and trade, repeat and disable: few are accepted, so a big share is undone
            ...withUndo([...rareTokenMoves, ...rareHostMoves], UNDO_SHARE_RARE),
            ...playerMoves,
            ...undoMoves,
          ],
          { maxCommands: MAX_MOVES, size: 'max', replayPath },
        ),
        gameSetupArb,
        async (moves, setup) => {
          const sim = await startSim(setup, decksDir, allInvariants);
          try {
            await fc.asyncModelRun(() => ({ model: {}, real: sim }), moves);
            const { phase, table } = await sim.game();
            games.played += 1;
            if (phase === 'ended') games.ended += 1;
            if (phase === 'ended' && table?.deck.length === 0) games.deckRanOut += 1;
          } finally {
            await sim.stop();
          }
        },
      );
      // A failure that needs many moves shrinks slowly: stop before the test timeout, so the report still comes
      const details = await fc.check(property, {
        seed,
        numRuns: runs,
        path,
        endOnFailure: path !== undefined,
        interruptAfterTimeLimit: runs * MS_PER_GAME * SHRINK_SHARE,
        markInterruptAsFailure: true,
      });
      if (!details.failed) {
        const summary = [...moveCounts].map(([kind, { accepted, refused }]) => `${kind} ${accepted}/${refused}`);
        console.log(
          `moves accepted/refused: ${summary.join(', ')}; games: ${JSON.stringify(games)}; window reveals: ${JSON.stringify(revealCounts)}; pauses: ${JSON.stringify(pauseCounts)}; resumes: ${JSON.stringify(resumeCounts)}; refusals in a paused game: ${JSON.stringify(pausedRefusals)}; undone: ${JSON.stringify(undoCounts)}; host plays: ${JSON.stringify(hostPlayCounts)}; table: ${JSON.stringify(playerCounts)}`,
        );
        if (checksCoverage) expectCoverage();
        return;
      }
      // Stopped by the time limit before any game failed: there is nothing to replay
      if (details.interrupted && details.counterexample === null)
        throw new Error(
          `The run took too long (over ${Math.round((runs * MS_PER_GAME * SHRINK_SHARE) / 1000)} s) and found no counterexample. ` +
            'The machine may be slow: run it again, or with fewer SIM_RUNS.',
        );
      const report = fc.defaultReportMessage(details) ?? '';
      const replay = /replayPath="([^"]+)"/.exec(report)?.[1];
      const { errorInstance } = details;
      throw new Error(
        `${report}\nGot error: ${errorInstance instanceof Error ? errorInstance.message : String(errorInstance)}` +
          '\n\nReplay the short game:\n' +
          `  SIM_SEED=${details.seed} SIM_PATH=${details.counterexamplePath}${replay ? ` SIM_REPLAY=${replay}` : ''} ` +
          'pnpm exec jest apps/music-party/src/simulation',
      );
    },
    runs * MS_PER_GAME,
  );

  // The fair games have their own test and time: a slow run of the random games must not leave them no time. A replay
  // of one random game skips them.
  (path === undefined && replayPath === undefined ? it : it.skip)(
    'ends fair games in the turns the rules give, a tie-break and the cap of tokens among them',
    async () => {
      for (const games of Object.values(fairGameKinds))
        await fc.assert(fairGamesEndInKnownTurns(decksDir, games), { seed, numRuns: FAIR_RUNS_PER_KIND });
      // Each kind of fair game drives its case, so these hold on every seed
      expect(unseen(endCounts)).toEqual([]);
      // A right answer at 5 tokens gave no token: the first seat of a `target` game wins 4 verdicts in a row
      expect(capCounts.given).toBeGreaterThan(0);
      // "Play again" and the next start ran, and the restart of an ended game cleared the undo steps that were there
      expect(PLAY_AGAIN_MOVES.filter((kind) => !moveCounts.get(kind)?.accepted)).toEqual([]);
      expect(undoCounts.cleared).toBeGreaterThan(0);
      // The end of every fair game was taken back and came again with the same ranking
      expect(undoCounts.endedAgain).toBeGreaterThan(0);
    },
    FAIR_TIMEOUT_MS,
  );
});
