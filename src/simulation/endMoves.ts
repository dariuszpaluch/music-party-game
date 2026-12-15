// The end of a game and "Zagraj jeszcze raz": "fair" turns that play a game on quickly (the way to the end: random
// moves seldom get there) and "play again" with a new game. The rules of the end are in `endRules.ts`.
import fc from 'fast-check';
import { isDeepStrictEqual } from 'util';

import type { GameState, Player, Table } from '../server/game/state';
import { turnIdOf } from '../server/game/views';
import { START_TOKENS } from '../shared/game';
import { goOn } from './endRules';
import { cardsOf, disabledCount, latestGame, move, type Sent, type Sim, type SimCommand } from './harness';
import { guestName, joinChange } from './playerRules';
import { noOneLeftAfterThief, revealGivesCardOnce } from './reveals';
import { verdictChange } from './tokenRules';
import { gapChange, gapOf, nextChange, sendGap } from './turnMoves';

/**
 * Who types the right answer in fair turns (the others say nothing and the host presses "Nie"):
 * `none` - nobody, so everybody stays level; `first` - the first seat, who then leads on tokens;
 * `tieBreaker` - the first leader of a tie-break round, so the tie-break has a winner.
 */
export type Typist = 'none' | 'first' | 'tieBreaker';

/**
 * Whether the active player types the right answer in this turn.
 * @param typist - Who types.
 * @param sim - The game.
 * @param table - The table.
 */
const types = (typist: Typist, sim: Sim, table: Table): boolean =>
  typist === 'first'
    ? table.turn.playerId === sim.seats[0].playerId
    : typist === 'tieBreaker' && table.tieBreak?.[0] === table.turn.playerId;

/**
 * What one fair step sends: the host or the active player does what goes on, with the right gap.
 * @param typist - Who types the right answer.
 * @returns the act of a move.
 */
const fairAct =
  (typist: Typist) =>
  async (sim: Sim, state: GameState): Promise<Sent | null> => {
    const kind = goOn(state);
    const { table } = state;
    if (!table || state.phase !== 'playing' || !kind) return null;
    if (kind === 'resume') {
      const res = await sim.send('/host/game/resume');
      return {
        res,
        expect: 'ok',
        kind: 'resume',
        changes: (_b, { table: now }) => assertThat(!now?.paused, 'still paused'),
      };
    }
    if (kind === 'endGame')
      return { res: await sim.send('/host/game/restart'), expect: 'ok', kind: 'playAgain', changes: cleanLobby };
    if (kind === 'addPlayer') {
      const res = await sim.send('/host/players', { name: guestName(sim) });
      return { res, expect: 'ok', kind: 'join', changes: joinChange(false) };
    }
    if (kind === 'lockIn') {
      const gap = gapOf(state, 'right');
      const answer = types(typist, sim, table) ? { title: table.turn.card.title, artist: table.turn.card.artist } : {};
      const res = await sendGap(sim, state, 'lock-in', { gap, ...answer });
      return { res, expect: 'ok', kind: 'lock-in', changes: gapChange('lock-in', gap) };
    }
    if (kind === 'windowEnds' || kind === 'thiefClock') {
      if (!(await sim.clockRunsOut())) throw new Error('simulator: a clock must run in this step');
      // A thief clock that ends the last chance to steal reveals at once
      const windowRunsOn: NonNullable<Sent['changes']> = ({ table: was }, { table: now }) =>
        now?.turn.step === 'revealed' && was
          ? assertThat(noOneLeftAfterThief(state, was.turn), 'the window ended with a challenger left')
          : assertThat(now?.turn.step === 'stealing' && !now.turn.thief?.picking, 'the window did not run on');
      return {
        expect: 'ok',
        kind: kind === 'windowEnds' ? 'stealWindowEnds' : 'thiefClockRunsOut',
        changes: kind === 'windowEnds' ? revealGivesCardOnce : windowRunsOn,
      };
    }
    if (kind === 'verdict') {
      const accepted = types(typist, sim, table);
      const res = await sim.send('/host/game/answer', { accepted, turnId: turnIdOf(table.turn.card.trackId) });
      return { res, expect: 'ok', kind: 'verdict', changes: verdictChange(accepted) };
    }
    return { res: await sim.send('/host/game/next'), expect: 'ok', kind: 'next', changes: nextChange };
  };

/**
 * Throws when a condition does not hold.
 * @param ok - The condition.
 * @param message - What is wrong.
 */
const assertThat = (ok: boolean, message: string): void => {
  if (!ok) throw new Error(message);
};

/**
 * One fair step.
 * @param typist - Who types the right answer.
 * @param quick - Skip the costly part of the invariants after the step.
 */
export const fairStep = (typist: Typist, quick = false): SimCommand =>
  move(`fairStep(${typist})`, fairAct(typist), quick);

const MAX_ADVANCE_STEPS = 5;

/** Fair steps (the host or the player does what goes on) until the turn is at the gap pick. A paused game: nothing. */
export const toGuessing: SimCommand = {
  check: () => true,
  run: async (model, sim) => {
    for (let i = 0; i < MAX_ADVANCE_STEPS; i += 1) {
      const { phase, table } = await latestGame(sim);
      if (phase !== 'playing' || !table || table.paused || table.turn.step === 'guessing') return;
      await fairStep('none', true).run(model, sim);
    }
  },
  toString: () => 'toGuessing',
};

const FULL_CHECK_EVERY = 4;
const MAX_FAIR_STEPS = 30;

/** Fair steps one after the other until the game ends or the steps are used: the quick way to the end of a game. */
const fairRunMove = fc
  .record({
    steps: fc.integer({ min: 6, max: MAX_FAIR_STEPS }),
    typist: fc.constantFrom<Typist>('none', 'first', 'first', 'tieBreaker', 'tieBreaker'),
  })
  .map(({ steps, typist }): SimCommand => {
    const [quick, full] = [fairStep(typist, true), fairStep(typist)];
    return {
      check: () => true,
      run: async (model, sim) => {
        // The costly rules look at every 4th step and at the last one
        for (let i = 0; i < steps && (await latestGame(sim)).phase === 'playing'; i += 1)
          await (i % FULL_CHECK_EVERY === FULL_CHECK_EVERY - 1 || i === steps - 1 ? full : quick).run(model, sim);
      },
      toString: () => `fairRun(steps=${steps}, typist=${typist})`,
    };
  });

/** The start of a game: the same players, no cards, the tokens of the start, the target and the settings of the game before. */
const cleanLobby: NonNullable<Sent['changes']> = (before, after) => {
  const seat = ({ tokens: _t, timeline: _l, stats: _s, ...player }: Player) => player;
  const clean = after.players.every(
    ({ tokens, timeline, stats }) => tokens === START_TOKENS && !timeline.length && !stats.steals && !stats.right,
  );
  if (after.phase !== 'lobby' || after.table || after.result || after.removed.length || after.undo.length || !clean)
    throw new Error('the lobby is not clean');
  if (!isDeepStrictEqual(before.players.map(seat), after.players.map(seat))) throw new Error('the players changed');
  if (after.target !== before.table?.target || !isDeepStrictEqual(after.settings, before.settings))
    throw new Error(`the target is ${after.target}, not ${before.table?.target}, or the settings changed`);
};

const playAgainPools = new WeakMap<Sim, number>();

/**
 * Whether the next game has songs: the songs of the first game, less the songs the host disabled for good since.
 * @param sim - The game.
 * @param players - How many players the next game has (each gets a start card).
 */
const hasSongsForAnotherGame = async (sim: Sim, players: number): Promise<boolean> => {
  const pool = playAgainPools.get(sim) ?? sim.cards.size;
  playAgainPools.set(sim, pool);
  return pool - (await disabledCount(sim)) > players;
};

/** "Zagraj jeszcze raz" on an ended game: back to a clean lobby with the same players. Any other game: nothing is sent. */
const restartMove = move('playAgain', async (sim, state) => {
  if (state.phase !== 'ended' || !(await hasSongsForAnotherGame(sim, state.players.length))) return null;
  return {
    res: await sim.send('/host/game/restart'),
    expect: 'ok',
    changes: cleanLobby,
  } satisfies Sent;
});

/** The host starts the next game from the lobby: a game as the first one, with its own cards. */
const startAgainMove = move('startAgain', async (sim, state) => {
  // No player (the host removed them all and ended the game), or too many players for the songs: the host must add or remove first
  if (state.phase !== 'lobby' || !state.players.length || !(await hasSongsForAnotherGame(sim, state.players.length)))
    return null;
  const res = await sim.send('/host/game/start');
  if (res.ok) sim.cards = cardsOf(await sim.game());
  return {
    res,
    expect: 'ok',
    changes: (before, { phase, table, players }) => {
      const fresh = players.every(({ tokens, timeline }) => tokens === START_TOKENS && timeline.length === 1);
      if (phase !== 'playing' || !table || !fresh || table.round !== 1 || table.tieBreak || table.discard.length)
        throw new Error('the new game is not a fresh game');
      if (table.target !== before.target || table.turn.step !== 'guessing') throw new Error('wrong target or turn');
    },
  } satisfies Sent;
});

/** "Zagraj jeszcze raz" and the start of the next game, one after the other (the lobby between is only seen by the rules). */
export const playAgain: SimCommand = {
  check: () => true,
  run: async (model, sim) => {
    await restartMove.run(model, sim);
    await startAgainMove.run(model, sim);
  },
  toString: () => 'playAgainAndStart',
};
const playAgainMove = fc.constant(playAgain);

/**
 * A share of a slot of the move list: fair turns are a quick way to the end of a game and "play again" a way to a
 * second game, but both cost many requests, so they take a small part of a slot of `playOn`.
 * @param playOn - The move the slot had.
 */
export const withEndMoves = (playOn: fc.Arbitrary<SimCommand>): fc.Arbitrary<SimCommand> =>
  fc.oneof(
    { arbitrary: playOn, weight: 6 },
    { arbitrary: fairRunMove, weight: 2 },
    { arbitrary: playAgainMove, weight: 1 },
  );
