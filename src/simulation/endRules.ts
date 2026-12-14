// The rules of the end of a game: when a game ends, who is first on the end screen, and that the host can always go on.
// The end rules are written again here, not taken from the game (`game/ending.ts`). The moves that play a game to its
// end are in `endMoves.ts`.
import { isDeepStrictEqual } from 'util';

import { nextDeadline } from '../server/game/clock';
import type { GameState, Player, Table } from '../server/game/state';
import { hostView } from '../server/game/views';
import type { Standing } from '../shared/game';
import { seatsInGame, type Invariant, type Sim } from './harness';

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
 * Throws when the end screen of an ended game does not rank the players as expected, on the TV and on every phone.
 * @param state - The ended game.
 * @param sim - The game.
 * @param table - The table at the last turn before the end (it decides who shares 1st place).
 */
const expectRanking = async (state: GameState, sim: Sim, table: Table): Promise<void> => {
  const expected = expectedPlaces(state.players, table);
  sameRanking('the TV', hostView(state, sim.now()).standings, expected);
  for (const { playerId, token } of seatsInGame(sim, state)) {
    const view = JSON.parse(await sim.read('/player/view', token)) as {
      standings: Standing[] | null;
    };
    sameRanking(`phone ${playerId}`, view.standings, expected);
  }
};

/**
 * The host removes a player. Only the removal of the active player can end the game, and it uses the end rule of
 * "Następny": the round is over after the player who went, so the rest of the table decides. With nobody left the game
 * waits for a new player. The table to rank is the old one without the removed player.
 * @param before - The game before the removal.
 * @param state - The game after it.
 * @param sim - The game.
 */
const endsAfterRemoval = async (before: GameState, state: GameState, sim: Sim): Promise<void> => {
  const table = before.phase === 'playing' ? before.table : null;
  const gone = before.players.find(({ id }) => !state.players.some((player) => player.id === id));
  if (!table || !gone) return;
  const without = (ids: readonly string[]): string[] => ids.filter((id) => id !== gone.id);
  // The pointer is one before the player who goes on: `playersLeftInRound` starts after it
  const rest: Table = {
    ...table,
    order: without(table.order),
    tieBreak: table.tieBreak && without(table.tieBreak),
    turnIndex: table.turnIndex - 1,
  };
  const ends = table.turn.playerId === gone.id && state.players.length > 0 && gameEndsAfter(state.players, rest);
  if (ends !== (state.phase === 'ended'))
    throw new Error(
      `after the removal the game ${state.phase === 'ended' ? 'ended' : 'went on'}, but it must ${ends ? 'end' : 'go on'}`,
    );
  if (ends) await expectRanking(state, sim, rest);
};

/**
 * A game ends only by the rules, and always when they say so: after each "Następny" (a click or the auto-advance) the
 * game is `ended` exactly when the deck is used up, or the round is over with someone at the target (or in a tie-break)
 * and one player leading. The end screen then ranks the players by cards, then tokens, on the TV and on every phone.
 * Standings exist only in an ended game. The removal of the active player ends the game by the same rule.
 */
export const endsByTheRules: Invariant = async (state, sim, before) => {
  if ((state.phase === 'ended') !== (state.result !== null))
    throw new Error(`the phase is ${state.phase}, but the result is ${JSON.stringify(state.result)}`);
  if (sim.lastMove === 'remove' && before) return endsAfterRemoval(before, state, sim);
  const was = before?.phase === 'playing' ? before.table : null;
  // An undo takes the game back (also from the end): it is not a "Następny"
  if (sim.lastMove === 'undo' || !before || !was || state.phase === 'lobby') return;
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
  await expectRanking(state, sim, was);
};

/** What the host can do to go on in a state of the game. */
export type GoOn =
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
export const goOn = (state: GameState): GoOn | null => {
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
