import { isDeepStrictEqual } from 'util';

import { nextDeadline } from '../server/game/clock';
import type { GameState, Player, Table } from '../server/game/state';
import { tvView } from '../server/game/views';
import type { Standing } from '../shared/game';
import { joinedPlayersInGame, type Invariant, type Sim } from './harness';

export const endCounts = {
  target: 0,
  deck: 0,
  tieBreak: 0,
  tieBreakStarted: 0,
};

export const resetEndCounts = (): void => {
  Object.assign(endCounts, {
    target: 0,
    deck: 0,
    tieBreak: 0,
    tieBreakStarted: 0,
  });
};

const scoreOf = ({ timeline, tokens }: Player): [number, number] => [timeline.length, tokens];

const ahead = (a: Player, b: Player): boolean => {
  const [[cardsA, tokensA], [cardsB, tokensB]] = [scoreOf(a), scoreOf(b)];

  return cardsA > cardsB || (cardsA === cardsB && tokensA > tokensB);
};

const sharedPlacesOf = (players: readonly Player[], offset = 0): Record<string, number> =>
  Object.fromEntries(players.map((player) => [player.id, offset + 1 + players.filter((o) => ahead(o, player)).length]));

const playersLeftInRound = ({ order, turnIndex, tieBreak }: Table): string[] =>
  order.slice(turnIndex + 1).filter((id) => !tieBreak || tieBreak.includes(id));

const gameEndsAfter = (players: readonly Player[], table: Table): boolean => {
  if (!table.deck.length) {
    return true;
  }

  const reached = players.some(({ timeline }) => timeline.length >= table.target) || !!table.tieBreak;
  const leaders = players.filter((player) => !players.some((other) => ahead(other, player)));

  return playersLeftInRound(table).length === 0 && reached && leaders.length === 1;
};

const expectedPlaces = (players: readonly Player[], table: Table): Record<string, number> => {
  const shared = !table.deck.length && table.tieBreak && playersLeftInRound(table).length ? table.tieBreak : [];

  if (!shared.length) {
    return sharedPlacesOf(players);
  }

  const rest = players.filter(({ id }) => !shared.includes(id));

  return {
    ...Object.fromEntries(shared.map((id) => [id, 1])),
    ...sharedPlacesOf(rest, shared.length),
  };
};

const sameRanking = (who: string, standings: Standing[] | null, expected: Record<string, number>): void => {
  const shown = Object.fromEntries((standings ?? []).map(({ playerId, place }) => [playerId, place]));

  if (!isDeepStrictEqual(shown, expected) || standings?.length !== Object.keys(expected).length) {
    throw new Error(`${who} shows the places ${JSON.stringify(standings)}, not ${JSON.stringify(expected)}`);
  }
};

const expectRanking = async (state: GameState, sim: Sim, table: Table): Promise<void> => {
  const expected = expectedPlaces(state.players, table);
  sameRanking('the TV', tvView(state, sim.now()).standings, expected);

  for (const { playerId, playerKey } of joinedPlayersInGame(sim, state)) {
    const view = JSON.parse(await sim.read('/player/view', playerKey)) as {
      standings: Standing[] | null;
    };
    sameRanking(`phone ${playerId}`, view.standings, expected);
  }
};

const expectTieBreakMayStart = ({ table, players }: GameState, tiedBefore: readonly string[]): void => {
  const isNew = !tiedBefore.length && !!table?.tieBreak;

  if (isNew && !players.some(({ timeline }) => timeline.length >= table.target)) {
    throw new Error(`a tie-break of ${table.tieBreak} started, but nobody has ${table.target} cards`);
  }
};

const endsAfterRemoval = async (before: GameState, state: GameState, sim: Sim): Promise<void> => {
  const table = before.phase === 'playing' ? before.table : null;
  const gone = before.players.find(({ id }) => !state.players.some((player) => player.id === id));

  if (!table || !gone) {
    return;
  }

  const without = (ids: readonly string[]): string[] => ids.filter((id) => id !== gone.id);
  const tiedLeft = without(table.tieBreak ?? []);
  const rest: Table = {
    ...table,
    order: without(table.order),
    tieBreak: tiedLeft.length ? tiedLeft : null,
    turnIndex: table.turnIndex - 1,
  };
  expectTieBreakMayStart(state, tiedLeft);

  const ends = table.turn.playerId === gone.id && state.players.length > 0 && gameEndsAfter(state.players, rest);

  if (ends !== (state.phase === 'ended')) {
    throw new Error(
      `after the removal the game ${state.phase === 'ended' ? 'ended' : 'went on'}, but it must ${ends ? 'end' : 'go on'}`,
    );
  }

  if (ends) {
    await expectRanking(state, sim, rest);
  }
};

/**
 * After each "Następny" (a click or the auto-advance) the game is `ended` exactly when the deck is used up, or the round
 * is over with someone at the target (or in a tie-break) and one player leads. Standings exist only in an ended game.
 * The removal of the active player ends the game by the same rule. A tie-break is over when its last tied leader is removed.
 * A new tie-break starts only when someone is at the target.
 */
export const endsByTheRules: Invariant = async (state, sim, before) => {
  if ((state.phase === 'ended') !== (state.result !== null)) {
    throw new Error(`the phase is ${state.phase}, but the result is ${JSON.stringify(state.result)}`);
  }

  if (sim.lastMove === 'remove' && before) {
    return endsAfterRemoval(before, state, sim);
  }

  const was = before?.phase === 'playing' ? before.table : null;

  if (sim.lastMove === 'undo' || !before || !was || state.phase === 'lobby') {
    return;
  }

  expectTieBreakMayStart(state, was.tieBreak ?? []);

  if (!was.tieBreak && state.table?.tieBreak) {
    endCounts.tieBreakStarted += 1;
  }

  // Omit song after a reveal takes the Card back and gives the same player a new one: the Turn goes on.
  if (sim.lastMove === 'omitSong' && state.phase === 'playing') {
    return;
  }

  const movedOn = state.phase === 'ended' || state.table.turn.step !== 'revealed';

  if (was.turn.step !== 'revealed' || !movedOn) {
    return;
  }

  const ends = gameEndsAfter(before.players, was);

  if (ends !== (state.phase === 'ended')) {
    throw new Error(
      `after the reveal the game ${state.phase === 'ended' ? 'ended' : 'went on'}, but it must ${ends ? 'end' : 'go on'}`,
    );
  }

  if (!ends) {
    return;
  }

  endCounts[endKindOf(was)] += 1;
  await expectRanking(state, sim, was);
};

const endKindOf = ({ deck, tieBreak }: Pick<Table, 'deck' | 'tieBreak'>): 'deck' | 'tieBreak' | 'target' => {
  if (!deck.length) {
    return 'deck';
  }

  return tieBreak ? 'tieBreak' : 'target';
};

export type GoOn =
  | 'start'
  | 'endFinishedGame'
  | 'addPlayer'
  | 'endGame'
  | 'resume'
  | 'giveAnswer'
  | 'windowEnds'
  | 'thiefClock'
  | 'verdict'
  | 'next';

export const goOn = (state: GameState): GoOn | null => {
  if (state.phase === 'lobby') {
    return state.players.length ? 'start' : 'addPlayer';
  }

  if (state.phase === 'ended') {
    return 'endFinishedGame';
  }

  const { table } = state;

  if (table.paused) {
    return 'resume';
  }

  if (!table.order.length && !table.turnSkip.length) {
    return table.deck.length ? 'addPlayer' : 'endGame';
  }

  const { turn } = table;

  if (turn.step === 'placing') {
    return 'giveAnswer';
  }

  if (turn.step === 'stealing') {
    if (nextDeadline(state) === null) {
      return null;
    }

    return turn.thief?.selecting ? 'thiefClock' : 'windowEnds';
  }

  return turn.answer?.verdict === 'pending' ? 'verdict' : 'next';
};

/**
 * The real proof is the fair steps: they send the move that `goOn` names, and the game must accept it. This rule alone
 * only fails in a steal step with no deadline.
 */
export const hostCanGoOn: Invariant = (state) => {
  if (goOn(state) === null) {
    throw new Error(
      `stuck: nothing goes on in phase ${state.phase}, step ${state.table?.turn.step}, paused ${state.table?.paused}`,
    );
  }
};
