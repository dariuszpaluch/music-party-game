import { randomUUID } from 'crypto';

import { MAX_TOKENS, type AnswerMode, type Verdict } from '../../shared/game';
import { positionsOf } from '../../shared/positions';
import { checkAnswer, type Answer } from './answer';
import { isOver } from './deadline';
import { activePlayer, addTokens, changePlayer, findPlayer } from './players';
import { refuse } from './refusal';
import type { Card, GameState, Player, Turn } from './state';
import { tableOf, unpausedTableOf, withTurn } from './table';
import { insertAt, insertSorted, isOnTimeline, placementIsRight } from './timeline';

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

const checkPlacing = (state: GameState, playerId: string, nowMs?: number): void => {
  const { turn } = unpausedTableOf(state);

  if (turn.playerId !== playerId || turn.step !== 'placing') {
    refuse('not-your-turn');
  }

  if (nowMs !== undefined && turn.clock && isOver(turn.clock, nowMs)) {
    refuse('time-over');
  }
};

/** Refused with `bad-position` when the Timeline of the Active player has no such Position. */
export const checkPosition = (state: GameState, position: number): void => {
  if (!positionsOf(activePlayer(state)?.timeline ?? []).includes(position)) {
    refuse('bad-position');
  }
};

const checkPositionChoice = (state: GameState, playerId: string, position: number, nowMs?: number): void => {
  checkPlacing(state, playerId, nowMs);
  checkPosition(state, position);
};

export const select = (state: GameState, playerId: string, position: number, nowMs?: number): GameState => {
  checkPositionChoice(state, playerId, position, nowMs);

  if (tableOf(state).turn.position !== null) {
    refuse('already-confirmed');
  }

  return withTurn(state, { selection: position });
};

export const toConfirmedSelection = (state: GameState, position: number): GameState => {
  const { turn } = tableOf(state);
  const phone = activePlayer(state)?.phone ?? false;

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

/**
 * Counts as TAK when the ask step is open. The verdict stays open; the reveal follows. Takes also the place between
 * two Cards of the same year: a game saved by an older version can have it as its Confirmed selection.
 */
export const giveAnswer = (
  state: GameState,
  playerId: string,
  position: number,
  typed: GivenAnswer = { title: '', artist: '' },
  nowMs?: number,
): GameState => {
  checkPlacing(state, playerId, nowMs);

  if (!isOnTimeline(activePlayer(state)?.timeline ?? [], position)) {
    refuse('bad-position');
  }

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

const settleAnswer = (state: GameState, verdict: Exclude<Verdict, 'pending'>): GameState => {
  const { turn } = tableOf(state);
  const { answer } = turn;

  if (!answer) {
    return refuse('no-answer');
  }

  const tokenGranted = verdict === 'given' && (activePlayer(state)?.tokens ?? MAX_TOKENS) < MAX_TOKENS;

  return withTurn(tokenGranted ? changePlayer(state, turn.playerId, (player) => addTokens(player, 1)) : state, {
    answer: { ...answer, verdict, tokenGranted },
  });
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

  const timeline = activePlayer(state)?.timeline ?? [];
  const right = placementIsRight(timeline, turn.position, turn.card.year);
  const thief = right
    ? undefined
    : turn.steals.find(
        (confirmed) =>
          findPlayer(state, confirmed.playerId) && placementIsRight(timeline, confirmed.position, turn.card.year),
      );
  const addCard = (player: Player): Player =>
    right
      ? {
          ...player,
          timeline: insertAt(player.timeline, turn.position ?? 0, turn.card),
          stats: { ...player.stats, right: player.stats.right + 1 },
        }
      : {
          ...player,
          timeline: insertSorted(player.timeline, turn.card),
          stats: { ...player.stats, steals: player.stats.steals + 1 },
        };
  const receiverId = right ? turn.playerId : thief?.playerId;
  const placed: GameState = {
    ...(receiverId ? changePlayer(state, receiverId, addCard) : state),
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
