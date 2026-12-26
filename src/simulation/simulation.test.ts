import fc from 'fast-check';
import { rm } from 'fs/promises';

import { allInvariants } from './allInvariants';
import { endCounts, resetEndCounts } from './endRules';
import { fairGameKinds, fairGamesEndInKnownTurns } from './fairGames';
import { gameSetupArb, moveCounts, startSim } from './harness';
import { hostMoves, rareHostMoves, resetHostCounts, songChangeCounts } from './hostMoves';
import { pausedRefusals } from './pauseProbes';
import { pauseCounts, resumeCounts } from './pauseRules';
import { playerMoves } from './playerMoves';
import { playerCounts, resetPlayerCounts } from './playerRules';
import { revealCounts } from './reveals';
import { DEFAULT_RUNS, DEFAULT_SEED, simSettings } from './settings';
import { songFileCounts } from './songFileTv';
import { spendViewCounts } from './spendViews';
import { stealMoves } from './stealMoves';
import { passCounts } from './stealRules';
import { writeTestCollections } from './testCollections';
import { activeTradeCounts, rareTokenMoves, resetActiveTradeCounts, tokenMoves } from './tokenMoves';
import { capCounts } from './tokenRules';
import { clockCounts, hostPlayCounts, resetClockCounts, resetHostPlayCounts, turnMoves } from './turnMoves';
import { undoMoves, withUndo } from './undoMoves';
import { resetUndoCounts, undoCounts } from './undoRules';

const MAX_MOVES = 150;
const UNDO_IN_10 = 2;
const UNDO_IN_10_RARE = 6;
const MS_PER_GAME = 4_000;
const SHRINK_SHARE = 0.8;
const FAIR_RUNS_PER_KIND = 2;
const FAIR_TIMEOUT_MS = 30_000;

const { seed, runs } = simSettings(process.env);
const path = process.env.SIM_PATH;
const replayPath = process.env.SIM_REPLAY;
const isDefaultSeed = seed === DEFAULT_SEED;
const checksCoverage = isDefaultSeed && path === undefined && replayPath === undefined && runs >= DEFAULT_RUNS;

const games = { played: 0, ended: 0, deckRanOut: 0 };
const BASIC_MOVES = ['select', 'confirm', 'askYes', 'askNo', 'answer', 'next', 'clockRunsOut'];
const STEAL_MOVES = [
  'claim',
  'pass',
  'thiefSelection',
  'thiefConfirmedSelection',
  'stealWindowEnds',
  'thiefClockRunsOut',
];
const TOKEN_MOVES = ['skip', 'trade', 'verdict', 'playOn'];
const END_MOVES = ['fairStep'];
const END_GAME_MOVES = ['endGame', 'startNextGame'];
const UNDO_KINDS = ['undo'];
const PLAYER_MOVES = ['join', 'remove'];
const REFUSED_MOVES = ['hostForPhone', 'removedPhone'];
const HOST_MOVES = ['pauseLater', 'pauseBreak', 'timePasses', 'repeatTurn', 'omitSong', 'stopAutoAdvance'];

const unseen = (counts: Record<string, number>): string[] =>
  Object.entries(counts)
    .filter(([, n]) => n === 0)
    .map(([name]) => name);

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
  expect(passCounts.early).toBeGreaterThan(0);
  expect(passCounts.afterThief).toBeGreaterThan(0);
  expect(unseen(hostPlayCounts)).toEqual([]);
  expect(unseen(playerCounts)).toEqual([]);
  expect(unseen(clockCounts)).toEqual([]);
  expect(unseen(activeTradeCounts)).toEqual([]);
  expect(unseen(revealCounts)).toEqual([]);
  expect(unseen(pauseCounts)).toEqual([]);
  expect(unseen(resumeCounts)).toEqual([]);
  expect(unseen(pausedRefusals)).toEqual([]);
  expect(unseen(songChangeCounts)).toEqual([]);
  expect(unseen(undoCounts.undone)).toEqual([]);
  expect(unseen(undoCounts.refused)).toEqual([]);
  expect(unseen(spendViewCounts)).toEqual([]);
  expect(unseen(songFileCounts)).toEqual([]);
};

describe('game simulator', () => {
  let collectionsDir: string;
  beforeAll(async () => {
    collectionsDir = await writeTestCollections();
  });
  afterAll(() => rm(collectionsDir, { recursive: true, force: true }));
  beforeEach(() => {
    moveCounts.clear();
    Object.assign(revealCounts, { active: 0, thief: 0, dropped: 0, wrongThief: 0 });
    songFileCounts.played = 0;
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
        fc.commands(
          [
            ...withUndo([...turnMoves, ...stealMoves], UNDO_IN_10),
            ...withUndo([...tokenMoves, ...hostMoves], UNDO_IN_10),
            ...withUndo([...rareTokenMoves, ...rareHostMoves], UNDO_IN_10_RARE),
            ...playerMoves,
            ...undoMoves,
          ],
          { maxCommands: MAX_MOVES, size: 'max', replayPath },
        ),
        gameSetupArb,
        async (moves, setup) => {
          const sim = await startSim(setup, collectionsDir, allInvariants);

          try {
            await fc.asyncModelRun(() => ({ model: {}, real: sim }), moves);
            const { phase, table } = await sim.game();
            games.played += 1;

            if (phase === 'ended') {
              games.ended += 1;
            }

            if (phase === 'ended' && table?.deck.length === 0) {
              games.deckRanOut += 1;
            }
          } finally {
            await sim.stop();
          }
        },
      );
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
          `moves accepted/refused: ${summary.join(', ')}; games: ${JSON.stringify(games)}; window reveals: ${JSON.stringify(revealCounts)}; pauses: ${JSON.stringify(pauseCounts)}; resumes: ${JSON.stringify(resumeCounts)}; refusals in a paused game: ${JSON.stringify(pausedRefusals)}; song changes: ${JSON.stringify(songChangeCounts)}; undone: ${JSON.stringify(undoCounts)}; host plays: ${JSON.stringify(hostPlayCounts)}; table: ${JSON.stringify(playerCounts)}`,
        );

        if (checksCoverage) {
          expectCoverage();
        }

        return;
      }

      if (details.interrupted && details.counterexample === null) {
        throw new Error(
          `The run took too long (over ${Math.round((runs * MS_PER_GAME * SHRINK_SHARE) / 1000)} s) and found no counterexample. ` +
            'The machine may be slow: run it again, or with fewer SIM_RUNS.',
        );
      }

      const report = fc.defaultReportMessage(details) ?? '';
      const replay = /replayPath="([^"]+)"/.exec(report)?.[1];
      const { errorInstance } = details;

      throw new Error(
        `${report}\nGot error: ${errorInstance instanceof Error ? errorInstance.message : String(errorInstance)}` +
          '\n\nReplay the short game:\n' +
          `  SIM_SEED=${details.seed} SIM_PATH=${details.counterexamplePath}${replay ? ` SIM_REPLAY=${replay}` : ''} ` +
          'pnpm exec jest src/simulation',
      );
    },
    runs * MS_PER_GAME,
  );

  (path === undefined && replayPath === undefined ? it : it.skip)(
    'ends fair games in the turns the rules give, a tie-break and the cap of tokens among them',
    async () => {
      for (const games of Object.values(fairGameKinds)) {
        await fc.assert(fairGamesEndInKnownTurns(collectionsDir, games), { seed, numRuns: FAIR_RUNS_PER_KIND });
      }

      if (isDefaultSeed) {
        expect(unseen(endCounts)).toEqual([]);
        expect(capCounts.given).toBeGreaterThan(0);
        expect(END_GAME_MOVES.filter((kind) => !moveCounts.get(kind)?.accepted)).toEqual([]);
        expect(undoCounts.cleared).toBeGreaterThan(0);
        expect(undoCounts.endedAgain).toBeGreaterThan(0);
      }
    },
    FAIR_TIMEOUT_MS,
  );
});
