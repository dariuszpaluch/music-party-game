import { STEAL_COST } from '../../shared/game';
import { startNextTurn } from './nextTurn';
import { addTokens, changePlayer, findPlayer } from './players';
import { refuse } from './refusal';
import type { GameState, Player, Table, Turn } from './state';
import { endIfAllPassed } from './steal';
import { endedTurn } from './turn';

const refundUnplayedSteals = (state: GameState, { step, steals, thief }: Turn): GameState => {
  if (step !== 'stealing') {
    return state;
  }

  const paid = [...steals.map(({ playerId }) => playerId), ...(thief?.selecting ? [thief.playerId] : [])];

  return paid.reduce(
    (refunded, playerId) => changePlayer(refunded, playerId, (player) => addTokens(player, STEAL_COST)),
    state,
  );
};

const takePlayerOut = (state: GameState, { id, playerKey }: Player): GameState => ({
  ...state,
  players: state.players.filter((other) => other.id !== id),
  removed: [...state.removed, { id, playerKey }],
  settings: state.settings.phoneHost === id ? { ...state.settings, phoneHost: null } : state.settings,
  undo: [],
});

const takeOffTable = (table: Table, { id, timeline }: Player): Table => {
  const index = table.order.indexOf(id);
  const isOther = (otherId: string): boolean => otherId !== id;
  const stillTied = table.tieBreak?.filter(isOther);

  return {
    ...table,
    order: table.order.filter(isOther),
    turnIndex: index !== -1 && index < table.turnIndex ? table.turnIndex - 1 : table.turnIndex,
    turnSkip: table.turnSkip.filter(isOther),
    tieBreak: stillTied?.length ? stillTied : null,
    droppedCards: [...table.droppedCards, ...timeline],
  };
};

const endTurn = (table: Table): Table => {
  const { turn, droppedCards } = table;
  const isCardInPlay = turn.step === 'placing' || turn.step === 'stealing';

  return {
    ...table,
    paused: false,
    droppedCards: isCardInPlay ? [...droppedCards, turn.card] : droppedCards,
    turn: endedTurn(turn, 'ended'),
  };
};

/**
 * Their cards are dropped and the player goes to `removed`. Undo steps are cleared. When nobody is left to play, the turn
 * stays revealed with outcome `ended` until the host adds a player. The tie-break ends with its last tied leader. A
 * removed Phone host clears the choice of the Phone host. The Steal window ends when nobody left can steal; in a paused
 * game it ends at the resume.
 */
export const removePlayer = (state: GameState, playerId: string): GameState => {
  const player = findPlayer(state, playerId) ?? refuse('no-player');

  if (state.phase === 'ended') {
    return refuse('not-playing');
  }

  const { table } = state;
  const isActive = table?.turn.playerId === playerId;
  const refunded = table && isActive ? refundUnplayedSteals(state, table.turn) : state;
  const stateWithoutPlayer = takePlayerOut(refunded, player);

  if (!table) {
    return stateWithoutPlayer;
  }

  const tableWithoutPlayer = takeOffTable(table, player);

  if (!isActive) {
    return endIfAllPassed({ ...stateWithoutPlayer, table: tableWithoutPlayer });
  }

  const ended = endTurn(tableWithoutPlayer);
  const isNobodyLeft = !ended.order.length && !ended.turnSkip.length;

  if (isNobodyLeft) {
    return { ...stateWithoutPlayer, table: ended };
  }

  const indexAfterRemoved = ended.turnIndex;

  return startNextTurn(stateWithoutPlayer, ended, indexAfterRemoved);
};
