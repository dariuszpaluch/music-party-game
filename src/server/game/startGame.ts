import { deckIsEnough, START_TOKENS } from '../../shared/game';
import { shuffle } from '../../shared/shuffle';
import { refuse } from './refusal';
import type { Card, GameState, PlayingGame, Table } from './state';
import { newTurn } from './turn';

type StartInput = {
  cards: readonly Card[];
  /** The ids of the Songs that still load. They join the Deck after `cards`. */
  upcoming?: string[];
  collections: Table['collections'];
  random: () => number;
};

export const start = (state: GameState, { cards, upcoming = [], collections, random }: StartInput): PlayingGame => {
  if (state.phase !== 'lobby') {
    return refuse('already-started');
  }

  if (!state.players.length) {
    return refuse('no-players');
  }

  if (!deckIsEnough(cards.length, state.players.length)) {
    return refuse('deck-empty');
  }

  const order = shuffle(
    state.players.map(({ id }) => id),
    random,
  );
  const startingCard = (playerId: string): Card => cards[order.indexOf(playerId)];
  const firstTurnCard = cards[order.length];

  return {
    phase: 'playing',
    removed: state.removed,
    target: state.target,
    settings: state.settings,
    result: null,
    undo: [],
    players: state.players.map((player) => ({ ...player, tokens: START_TOKENS, timeline: [startingCard(player.id)] })),
    table: {
      paused: false,
      turnSkip: [],
      collections,
      deck: cards.slice(order.length + 1),
      upcoming,
      droppedCards: [],
      order,
      turnIndex: 0,
      round: 1,
      target: state.target,
      turn: newTurn(order[0], firstTurnCard),
      tieBreak: null,
      lastTrade: null,
    },
  };
};
