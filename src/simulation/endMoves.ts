// The end of a game and "Zagraj jeszcze raz": the rules of when a game ends and who is first, "fair" turns that play
// a game on quickly (the way to the end: random moves seldom get there), "play again" with a new game, and the rule that
// the host can always go on. The end rules are written again here, not taken from the game (`game/ending.ts`).
import fc from 'fast-check';
import { isDeepStrictEqual } from 'util';

import { nextDeadline } from '../server/game/clock';
import type { GameState, Player, Table } from '../server/game/state';
import { hostView, turnIdOf } from '../server/game/views';
import { START_TOKENS, type Standing } from '../shared/game';
import {
  cardsOf,
  disabledCount,
  latestGame,
  move,
  seatsInGame,
  type Invariant,
  type Sent,
  type Sim,
  type SimCommand,
} from './harness';
import { guestName, joinChange } from './playerRules';
import { revealGivesCardOnce } from './reveals';
import { verdictChange } from './tokenRules';
import { gapChange, gapOf, nextChange, sendGap } from './turnMoves';

/** How the games of this run ended, and how many tie-break rounds started. The test reads it to check every case ran. */
export const endCounts = {
  target: 0,
  deck: 0,
  tieBreak: 0,
  tieBreakStarted: 0,
};

/**
 * Resets the counts of the ends.
 */
export const resetEndCounts = (): void => {
  Object.assign(endCounts, {
    target: 0,
    deck: 0,
    tieBreak: 0,
    tieBreakStarted: 0,
  });
};

/**
 * Who types the right answer in fair turns (the others say nothing and the host presses "Nie"):
 * `none` - nobody, so everybody stays level; `first` - the first seat, who then leads on tokens;
 * `tieBreaker` - the first leader of a tie-break round, so the tie-break has a winner.
 */
export type Typist = 'none' | 'first' | 'tieBreaker';

/** The cards and the tokens of a player: what the ranking is about. */
const scoreOf = ({ timeline, tokens }: Player): [number, number] => [timeline.length, tokens];

/**
 * Whether a player is ahead of another: more cards, or the same cards and more tokens.
 * @param a - A player.
 * @param b - Another player.
 */
const ahead = (a: Player, b: Player): boolean => {
  const [[cardsA, tokensA], [cardsB, tokensB]] = [scoreOf(a), scoreOf(b)];
  return cardsA > cardsB || (cardsA === cardsB && tokensA > tokensB);
};

/**
 * The places of a ranking: 1 and the number of players who are ahead. Equal players share a place (1, 1, 3).
 * @param players - The players that are ranked.
 * @param offset - Places taken by players ranked before them.
 * @returns the place of every player id.
 */
const placesOf = (players: readonly Player[], offset = 0): Record<string, number> =>
  Object.fromEntries(players.map((player) => [player.id, offset + 1 + players.filter((o) => ahead(o, player)).length]));

/**
 * The players who play a turn after the one in play in this round (all of them, or the tied leaders in a tie-break).
 * @param table - The table.
 */
const playersLeftInRound = ({ order, turnIndex, tieBreak }: Table): string[] =>
  order.slice(turnIndex + 1).filter((id) => !tieBreak?.length || tieBreak.includes(id));

/**
 * Whether "Następny" after this reveal ends the game: the deck is used up, or the round is over, someone has reached
 * the target (or it is a tie-break round) and one player leads alone.
 * @param players - The scores.
 * @param table - The table at the reveal.
 */
const gameEndsAfter = (players: readonly Player[], table: Table): boolean => {
  if (!table.deck.length) return true;
  const reached = players.some(({ timeline }) => timeline.length >= table.target) || !!table.tieBreak;
  const leaders = players.filter((player) => !players.some((other) => ahead(other, player)));
  return playersLeftInRound(table).length === 0 && reached && leaders.length === 1;
};

/**
 * The places the end screen must show. The one exception, as the game documents it: when the deck runs out in a
 * tie-break round that is not over, the tied leaders share 1st place whatever their cards.
 * @param players - The scores at the end.
 * @param table - The table at the last reveal (before the end).
 */
const expectedPlaces = (players: readonly Player[], table: Table): Record<string, number> => {
  const shared = !table.deck.length && table.tieBreak && playersLeftInRound(table).length ? table.tieBreak : [];
  if (!shared.length) return placesOf(players);
  const rest = players.filter(({ id }) => !shared.includes(id));
  return {
    ...Object.fromEntries(shared.map((id) => [id, 1])),
    ...placesOf(rest, shared.length),
  };
};

/**
 * Throws when a ranking is not the expected one.
 * @param who - The screen.
 * @param standings - What it shows.
 * @param expected - The places.
 */
const sameRanking = (who: string, standings: Standing[] | null, expected: Record<string, number>): void => {
  const shown = Object.fromEntries((standings ?? []).map(({ playerId, place }) => [playerId, place]));
  if (!isDeepStrictEqual(shown, expected) || standings?.length !== Object.keys(expected).length)
    throw new Error(`${who} shows the places ${JSON.stringify(standings)}, not ${JSON.stringify(expected)}`);
};

/**
 * A game ends only by the rules, and always when they say so: after each "Następny" (a click or the auto-advance) the
 * game is `ended` exactly when the deck is used up, or the round is over with someone at the target (or in a tie-break)
 * and one player leading. The end screen then ranks the players by cards, then tokens, on the TV and on every phone.
 * Standings exist only in an ended game.
 */
export const endsByTheRules: Invariant = async (state, sim, before) => {
  if ((state.phase === 'ended') !== (state.result !== null))
    throw new Error(`the phase is ${state.phase}, but the result is ${JSON.stringify(state.result)}`);
  const was = before?.phase === 'playing' ? before.table : null;
  // An undo takes the game back (also from the end): it is not a "Następny"
  // A removal can end a game too, with the players left as they are: it is not a "Następny"
  if (sim.lastMove === 'undo' || sim.lastMove === 'remove' || !before || !was || state.phase === 'lobby') return;
  if (!was.tieBreak && state.table?.tieBreak) endCounts.tieBreakStarted += 1;
  const movedOn = state.phase === 'ended' || (state.table && state.table.turn.step !== 'revealed');
  if (was.turn.step !== 'revealed' || !movedOn) return;
  const ends = gameEndsAfter(before.players, was);
  if (ends !== (state.phase === 'ended'))
    throw new Error(
      `after the reveal the game ${state.phase === 'ended' ? 'ended' : 'went on'}, but it must ${ends ? 'end' : 'go on'}`,
    );
  if (!ends) return;
  endCounts[!was.deck.length ? 'deck' : was.tieBreak ? 'tieBreak' : 'target'] += 1;
  const expected = expectedPlaces(state.players, was);
  sameRanking('the TV', hostView(state, sim.now()).standings, expected);
  for (const { playerId, token } of seatsInGame(sim, state)) {
    const view = JSON.parse(await sim.read('/player/view', token)) as {
      standings: Standing[] | null;
    };
    sameRanking(`phone ${playerId}`, view.standings, expected);
  }
};

/** What the host can do to go on in a state of the game. */
type GoOn =
  | 'start'
  | 'playAgain'
  | 'addPlayer'
  | 'endGame'
  | 'resume'
  | 'lockIn'
  | 'windowEnds'
  | 'thiefClock'
  | 'verdict'
  | 'next';

/**
 * The move that makes the game go on from this state, or null when there is none.
 * @param state - The stored game.
 */
const goOn = (state: GameState): GoOn | null => {
  // The lobby of a game the host ended with nobody left: a player has to be added first
  if (state.phase === 'lobby') return state.players.length ? 'start' : 'addPlayer';
  if (state.phase === 'ended') return 'playAgain';
  const table = state.table;
  if (!table) return null;
  if (table.paused) return 'resume';
  // The host removed everybody: the turn waits, and only a new player makes "Następny" work again. With no card left
  // for a start card no player can join: the host ends the game ("Zakończ grę")
  if (!table.order.length && !table.pending.length) return table.deck.length ? 'addPlayer' : 'endGame';
  const { turn } = table;
  // Every step has a move, and a window or a thief's pick has a clock that can run out
  if (turn.step === 'guessing') return 'lockIn';
  if (turn.step === 'stealing')
    return nextDeadline(state) === null ? null : turn.thief?.picking ? 'thiefClock' : 'windowEnds';
  return turn.answer?.verdict === 'pending' ? 'verdict' : 'next';
};

/**
 * A game never gets stuck. The real proof is the fair steps: they send the move that `goOn` names, and the game must
 * accept it. This rule alone only fails in a steal step with no deadline (nothing would end the window).
 */
export const hostCanGoOn: Invariant = (state) => {
  if (goOn(state) === null)
    throw new Error(
      `stuck: nothing goes on in phase ${state.phase}, step ${state.table?.turn.step}, paused ${state.table?.paused}`,
    );
};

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
      const windowRunsOn: NonNullable<Sent['changes']> = (_b, { table: now }) =>
        assertThat(now?.turn.step === 'stealing' && !now.turn.thief?.picking, 'the window did not run on');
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
