import { randomUUID } from 'crypto';

import { deckIsEnough, MAX_TOKENS, START_TOKENS, type AnswerMode, type Verdict } from '../../shared/game';
import type { MusicProblem } from '../../shared/music';
import { shuffle } from '../collections/buildDeck';
import { checkAnswer, type Answer } from './answer';
import { isOver } from './deadline';
import { finishGame, leadersOf, targetReached } from './ending';
import { refuse } from './refusal';
import type { Card, GameState, Player, Table, Turn } from './state';

/** Ported from Needledrop (MIT): `slotFits` in public/game.js. */
export const placementIsRight = (timeline: readonly { year: number }[], position: number, year: number): boolean => {
  const before = timeline[position - 1];
  const after = timeline[position];

  return (!before || before.year <= year) && (!after || year <= after.year);
};

/** A card goes after the cards of the same year. Ported from Needledrop (MIT): `insertSorted` in public/game.js. */
export const insertSorted = <T extends { year: number }>(timeline: readonly T[], card: T): T[] => {
  const index = timeline.findIndex((other) => other.year > card.year);
  const at = index === -1 ? timeline.length : index;

  return [...timeline.slice(0, at), card, ...timeline.slice(at)];
};

type StartInput = {
  cards: readonly Card[];
  /** Spotify ids of the Songs that still load. They join the Deck after `cards`. */
  upcoming?: string[];
  collections: Table['collections'];
  random: () => number;
};

export const newTurn = (playerId: string, card: Card): Turn => ({
  id: randomUUID(),
  playerId,
  card,
  step: 'placing',
  position: null,
  selection: null,
  outcome: null,
  cover: null,
  problem: null,
  durationMs: null,
  answer: null,
  steals: [],
  stealWindow: null,
  thief: null,
  passed: [],
  stolenBy: null,
  autoAdvanceStopped: false,
  ask: null,
  clock: null,
});

export const start = (state: GameState, { cards, upcoming = [], collections, random }: StartInput): GameState => {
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
    ...state,
    phase: 'playing',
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

const insertAt = (timeline: readonly Card[], index: number, card: Card): Card[] => [
  ...timeline.slice(0, index),
  card,
  ...timeline.slice(index),
];

export const tableOf = (state: GameState): Table =>
  state.phase === 'playing' && state.table ? state.table : refuse('not-playing');

/** Null when no game runs. */
export const turnStepOf = ({ phase, table }: GameState): Turn['step'] | null =>
  phase === 'playing' && table ? table.turn.step : null;

export const withTurn = (state: GameState, change: Partial<Turn>): GameState => {
  const table = tableOf(state);

  return { ...state, table: { ...table, turn: { ...table.turn, ...change } } };
};

const checkPositionChoice = (state: GameState, playerId: string, position: number, nowMs?: number): void => {
  const { turn, paused } = tableOf(state);

  if (paused) {
    refuse('paused');
  }

  if (turn.playerId !== playerId || turn.step !== 'placing') {
    refuse('not-your-turn');
  }

  if (nowMs !== undefined && turn.clock && isOver(turn.clock, nowMs)) {
    refuse('time-over');
  }

  const timeline = state.players.find(({ id }) => id === playerId)?.timeline ?? [];

  if (!Number.isInteger(position) || position < 0 || position > timeline.length) {
    refuse('bad-position');
  }
};

export const select = (state: GameState, playerId: string, position: number, nowMs?: number): GameState => {
  checkPositionChoice(state, playerId, position, nowMs);

  return withTurn(state, { selection: position });
};

export const toConfirmedSelection = (state: GameState, position: number): GameState => {
  const { turn } = tableOf(state);
  const phone = state.players.find(({ id }) => id === turn.playerId)?.phone ?? false;

  return withTurn(state, {
    position,
    selection: position,
    ...(turn.position === null && phone ? { ask: 'open' as const } : {}),
  });
};

export const confirmSelection = (state: GameState, playerId: string, position: number, nowMs?: number): GameState => {
  checkPositionChoice(state, playerId, position, nowMs);

  return toConfirmedSelection(state, position);
};

/** `mode: 'voice'` carries no text. */
export type GivenAnswer = Answer & { mode?: AnswerMode };

/** Counts as TAK when the ask step is open. The verdict stays open; the reveal follows. */
export const giveAnswer = (
  state: GameState,
  playerId: string,
  position: number,
  typed: GivenAnswer = { title: '', artist: '' },
  nowMs?: number,
): GameState => {
  checkPositionChoice(state, playerId, position, nowMs);
  const mode = typed.mode ?? 'type';
  const title = mode === 'voice' ? '' : typed.title.trim();
  const artist = mode === 'voice' ? '' : typed.artist.trim();
  const { ask } = tableOf(state).turn;

  return withTurn(state, {
    position,
    ask: ask === 'open' ? 'yes' : ask,
    answer: { title, artist, mode, verdict: 'pending', tokenGranted: false },
  });
};

const addToken = (player: Player, by: 1 | -1): Player => ({
  ...player,
  tokens: Math.min(MAX_TOKENS, Math.max(0, player.tokens + by)),
});

const settleAnswer = (state: GameState, verdict: Exclude<Verdict, 'pending'>): GameState => {
  const { turn } = tableOf(state);
  const { answer } = turn;

  if (!answer) {
    return refuse('no-answer');
  }

  const active = state.players.find(({ id }) => id === turn.playerId);
  const tokenGranted = verdict === 'given' && (active?.tokens ?? MAX_TOKENS) < MAX_TOKENS;

  return withTurn(
    {
      ...state,
      players: state.players.map((player) =>
        player.id === turn.playerId && tokenGranted ? addToken(player, 1) : player,
      ),
    },
    { answer: { ...answer, verdict, tokenGranted } },
  );
};

/** Refused unless the turn is revealed and the verdict is still open (it is decided once). */
export const judgeAnswer = (state: GameState, accepted: boolean): GameState => {
  const { turn } = tableOf(state);

  if (turn.step !== 'revealed') {
    return refuse('not-revealed');
  }

  if (!turn.answer) {
    return refuse('no-answer');
  }

  if (turn.answer.verdict !== 'pending') {
    return refuse('verdict-decided');
  }

  return settleAnswer(state, accepted ? 'given' : 'none');
};

export const reveal = (state: GameState): GameState => {
  const table = tableOf(state);
  const { turn } = table;

  if ((turn.step !== 'placing' && turn.step !== 'stealing') || turn.position === null) {
    return refuse('not-your-turn');
  }

  const active = state.players.find(({ id }) => id === turn.playerId);
  const right = placementIsRight(active?.timeline ?? [], turn.position, turn.card.year);
  const thief = right
    ? undefined
    : turn.steals.find(
        (confirmed) =>
          state.players.some(({ id }) => id === confirmed.playerId) &&
          placementIsRight(active?.timeline ?? [], confirmed.position, turn.card.year),
      );
  const placed: GameState = {
    ...state,
    players: state.players.map((player) => {
      if (right && player.id === turn.playerId) {
        return {
          ...player,
          timeline: insertAt(player.timeline, turn.position ?? 0, turn.card),
          stats: { ...player.stats, right: player.stats.right + 1 },
        };
      }

      if (player.id !== thief?.playerId) {
        return player;
      }

      return {
        ...player,
        timeline: insertSorted(player.timeline, turn.card),
        stats: { ...player.stats, steals: player.stats.steals + 1 },
      };
    }),
    table: {
      ...table,
      droppedCards: right || thief ? table.droppedCards : [...table.droppedCards, turn.card],
      turn: {
        ...turn,
        step: 'revealed',
        outcome: right ? 'right' : 'wrong',
        stolenBy: thief?.playerId ?? null,
        stealWindow: null,
      },
    },
  };
  const answer = turn.answer;

  return answer?.mode === 'type' && checkAnswer(answer, turn.card).correct ? settleAnswer(placed, 'given') : placed;
};

export const drawCard = (deck: readonly Card[]): { card: Card; deck: Card[] } | undefined =>
  deck.length ? { card: deck[0], deck: deck.slice(1) } : undefined;

/** In a tie-break the pointer skips players who are not tied. Past the last turn a new round starts and the players with a Turn skip join the order. The turn itself is unchanged. */
export const moveTo = (table: Table, index: number): Table => {
  const plays = (id: string): boolean => !table.tieBreak?.length || table.tieBreak.includes(id);
  const found = table.order.findIndex((id, i) => i >= index && plays(id));

  if (found !== -1) {
    return { ...table, turnIndex: found };
  }

  const order = [...table.order, ...table.turnSkip];

  return { ...table, order, turnSkip: [], turnIndex: Math.max(0, order.findIndex(plays)), round: table.round + 1 };
};

/** Undefined when the game ends at `index`. The scores come from `state`, which may be older than `table`. */
export const nextTable = (state: GameState, table: Table, index: number): Table | undefined => {
  const moved = moveTo(table, index);

  if (moved.round === table.round) {
    return moved;
  }

  if (!table.tieBreak && !targetReached(state)) {
    return moved;
  }

  const leaders = leadersOf(state.players);

  return leaders.length < 2 ? undefined : moveTo({ ...table, tieBreak: leaders }, table.order.length);
};

/** The tied leaders while a tie-break round is not finished; undefined otherwise. */
export const tieShare = (table: Table, index: number): string[] | undefined =>
  table.tieBreak && moveTo(table, index).round === table.round ? table.tieBreak : undefined;

/** True when the Deck has no card left, also none in `upcoming`: the app loads an upcoming card before it draws. */
export const deckIsEmpty = ({ deck, upcoming }: Table): boolean => !deck.length && !upcoming.length;

/** Who plays after a Turn. `nobody`: nobody is in the Turn order and nobody has a Turn skip. */
export type WhoComesNext =
  | { kind: 'turn'; table: Table; playerId: string }
  | { kind: 'end'; shared?: string[] }
  | { kind: 'nobody' };

/**
 * Who plays after the Turn at `index` (maybe in a new round or a tie-break), or the end of the game. Changes nothing.
 * The scores come from `state`, which may be older than `table`.
 */
export const whoComesNext = (state: GameState, table: Table, index: number): WhoComesNext => {
  if (deckIsEmpty(table)) {
    return { kind: 'end', shared: tieShare(table, index) };
  }

  const moved = nextTable(state, table, index);

  if (!moved) {
    return { kind: 'end' };
  }

  const playerId = moved.order[moved.turnIndex];

  return playerId ? { kind: 'turn', table: moved, playerId } : { kind: 'nobody' };
};

/** `whoComesNext` with the next card of the Deck. */
export type WhatComesNext =
  | Exclude<WhoComesNext, { kind: 'turn' }>
  | { kind: 'turn'; table: Table; playerId: string; card: Card };

/** `whoComesNext`, with the card drawn from `table.deck`. Changes nothing. Call it after the upcoming cards loaded. */
export const whatComesNext = (state: GameState, table: Table, index: number): WhatComesNext => {
  const drawn = drawCard(table.deck);

  if (!drawn) {
    return { kind: 'end', shared: tieShare(table, index) };
  }

  const coming = whoComesNext(state, table, index);

  return coming.kind === 'turn'
    ? { ...coming, table: { ...coming.table, deck: drawn.deck }, card: drawn.card }
    : coming;
};

/** Starts the Turn that `whatComesNext` gives, or ends the game with `table`. Refused when nobody can play. */
export const startNextTurn = (state: GameState, table: Table, index: number): GameState => {
  const coming = whatComesNext(state, table, index);

  switch (coming.kind) {
    case 'turn':
      return { ...state, table: { ...coming.table, turn: newTurn(coming.playerId, coming.card) } };
    case 'end':
      return finishGame({ ...state, table }, coming.shared);
    case 'nobody':
      return refuse('no-players');
  }
};

/** The Turn revealed with no card placed. `ended`: nobody plays on, so no Auto-advance starts. */
export const endedTurn = (turn: Turn, outcome: 'timeout' | 'ended'): Turn => ({
  ...turn,
  step: 'revealed',
  position: null,
  selection: null,
  answer: null,
  ask: null,
  outcome,
  clock: null,
  autoAdvanceStopped: outcome === 'ended',
});

export const next = (state: GameState): GameState => {
  const table = tableOf(state);

  if (table.paused) {
    return refuse('paused');
  }

  if (table.turn.step !== 'revealed') {
    return refuse('not-revealed');
  }

  return startNextTurn(state, table, table.turnIndex + 1);
};

const isCurrent = (state: GameState, spotifyId: string, step: Turn['step']): boolean =>
  state.table?.turn.card.spotifyId === spotifyId && state.table.turn.step === step;

/** With no card left the card stays and the host sees the problem. Returns the same object when the turn moved on. */
export const skipUnavailable = (state: GameState, spotifyId: string): GameState => {
  if (!isCurrent(state, spotifyId, 'placing')) {
    return state;
  }

  const table = tableOf(state);
  const drawn = drawCard(table.deck);

  if (!drawn) {
    return withTurn(state, { problem: 'song-unavailable' });
  }

  return {
    ...state,
    table: {
      ...table,
      deck: drawn.deck,
      droppedCards: [...table.droppedCards, table.turn.card],
      turn: newTurn(table.turn.playerId, drawn.card),
    },
  };
};

export const setProblem = (state: GameState, spotifyId: string, problem: MusicProblem | null): GameState =>
  state.table?.turn.card.spotifyId === spotifyId ? withTurn(state, { problem }) : state;

export const setDuration = (state: GameState, spotifyId: string, durationMs: number | null): GameState =>
  state.table?.turn.card.spotifyId === spotifyId ? withTurn(state, { durationMs }) : state;

/** Ignored before the reveal or when the turn moved on. */
export const setCover = (state: GameState, spotifyId: string, cover: string): GameState =>
  isCurrent(state, spotifyId, 'revealed') ? withTurn(state, { cover }) : state;
