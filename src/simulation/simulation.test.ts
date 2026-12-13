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
import { endCounts, resetEndCounts } from './endMoves';
import { fairGamesEndInKnownTurns } from './fairGames';
import { gameSetupArb, moveCounts, startSim, writeTestDecks } from './harness';
import { hostMoves, pauseCounts, resetHostCounts, resumeCounts } from './hostMoves';
import { revealCounts, stealMoves } from './stealMoves';
import { tokenMoves } from './tokenMoves';
import { capCounts } from './tokenRules';
import { turnMoves } from './turnMoves';

// The ticket number was the first seed. Every new move changes which games the seed makes, and the coverage minimums
// below need games with a rare event (a thief with a wrong gap, a pause at a thief pick): this one has them all
const DEFAULT_SEED = 540;
const DEFAULT_RUNS = 30;
const MAX_MOVES = 150;
const MS_PER_GAME = 2_000;
const SHRINK_SHARE = 0.8;
const FAIR_RUNS = 6;

const seed = Number(process.env.SIM_SEED ?? DEFAULT_SEED);
const runs = Number(process.env.SIM_RUNS ?? DEFAULT_RUNS);
const path = process.env.SIM_PATH;
const replayPath = process.env.SIM_REPLAY;
// The coverage minimums need the default run: a replay of one game or a short run has to stay free of them
const checksCoverage = path === undefined && replayPath === undefined && runs >= DEFAULT_RUNS;

/** How the games of this run ended (the moves are counted in `moveCounts`). */
const games = { played: 0, ended: 0, deckRanOut: 0 };
const BASIC_MOVES = ['select', 'pick', 'lock-in', 'next', 'clockRunsOut'];
const STEAL_MOVES = ['claim', 'stealPick', 'stealWindowEnds', 'thiefClockRunsOut'];
const TOKEN_MOVES = ['skip', 'trade', 'verdict', 'playOn'];
const END_MOVES = ['fairStep', 'playAgain', 'startAgain'];
const HOST_MOVES = [
  'pause',
  'pauseLater',
  'pauseBreak',
  'resume',
  'timePasses',
  'timePassesPaused',
  'repeatTurn',
  'disableSong',
  'stopAutoNext',
];

/** The names of the cases a run never met (the report shows which). */
const unseen = (counts: Record<string, number>): string[] =>
  Object.entries(counts)
    .filter(([, n]) => n === 0)
    .map(([name]) => name);

/** A run whose moves are all refused or never played checks nothing: the rules about it must not go quiet. */
const expectCoverage = (): void => {
  const idle = [...BASIC_MOVES, ...STEAL_MOVES, ...TOKEN_MOVES, ...HOST_MOVES, ...END_MOVES].filter(
    (kind) => !moveCounts.get(kind)?.accepted,
  );
  expect({ idle }).toEqual({ idle: [] });
  // The card went to the active player, to a thief and to the discard pile after a window, and a wrong thief got none
  expect(unseen(revealCounts)).toEqual([]);
  // A right answer at 5 tokens gave no token
  expect(capCounts.given).toBeGreaterThan(0);
  // A pause and a resume changed the game in every step, and a paused game refused the phone moves sent to it
  expect(unseen(pauseCounts)).toEqual([]);
  expect(unseen(resumeCounts)).toEqual([]);
  expect(moveCounts.get('pausedPhone')?.refused).toBeGreaterThan(0);
  expect(games.ended).toBeGreaterThan(0);
  expect(games.deckRanOut).toBeGreaterThan(0);
  // Games ended by the target, by the deck and after a tie-break round, and a tie-break round started
  expect(unseen(endCounts)).toEqual([]);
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
    resetHostCounts();
    resetEndCounts();
    Object.assign(games, { played: 0, ended: 0, deckRanOut: 0 });
  });

  it(
    'keeps the rules after every move of random games',
    async () => {
      const property = fc.asyncProperty(
        // The moves first: fast-check shrinks them first, while the set-up is still the one that failed.
        // size 'max': the default size gives about 10 moves, too few for a small deck to run out
        fc.commands([...turnMoves, ...stealMoves, ...tokenMoves, ...hostMoves], {
          maxCommands: MAX_MOVES,
          size: 'max',
          replayPath,
        }),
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
          `moves accepted/refused: ${summary.join(', ')}; games: ${JSON.stringify(games)}; window reveals: ${JSON.stringify(revealCounts)}; pauses: ${JSON.stringify(pauseCounts)}; ends: ${JSON.stringify(endCounts)}; resumes: ${JSON.stringify(resumeCounts)}; given verdicts at the cap: ${capCounts.given}`,
        );
        // The fair games: they end in the turns the rules give (a tie-break among them too). They have their own seed
        if (path === undefined && replayPath === undefined)
          await fc.assert(fairGamesEndInKnownTurns(decksDir), { seed, numRuns: Math.min(runs, FAIR_RUNS) });
        if (checksCoverage) expectCoverage();
        return;
      }
      const report = fc.defaultReportMessage(details) ?? '';
      const replay = /replayPath="([^"]+)"/.exec(report)?.[1] ?? '';
      const { errorInstance } = details;
      throw new Error(
        `${report}\nGot error: ${errorInstance instanceof Error ? errorInstance.message : String(errorInstance)}` +
          '\n\nReplay the short game:\n' +
          `  SIM_SEED=${details.seed} SIM_PATH=${details.counterexamplePath} SIM_REPLAY=${replay} ` +
          'pnpm exec jest apps/music-party/src/simulation',
      );
    },
    runs * MS_PER_GAME,
  );
});
