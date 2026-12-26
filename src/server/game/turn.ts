import { randomUUID } from 'crypto';

import { MAX_TOKENS, type AnswerMode, type Verdict } from '../../shared/game';
import { positionsOf } from '../../shared/positions';
import { checkAnswer, type Answer } from './answer';
import { isOver } from './deadline';
import { activePlayer, addTokens, changePlayer, findPlayer } from './players';
import { refuse } from './refusal';
import type { AnsweredTurn, Card, PlacingTurn, PlayingGame, Player, Turn, UnansweredTurn } from './state';
import { placingTurnOf, unpausedTableOf, withTurn } from './table';
import { insertAt, insertSorted, isOnTimeline, placementIsRight } from './timeline';

export const newTurn = (playerId: string, card: Card): PlacingTurn => ({
  id: randomUUID(),
  playerId,
  card,
  step: 'placing',
  position: null,
  selection: null,
  problem: null,
  durationMs: null,
  answer: null,
  ask: null,
  clock: null,
});

/** The Turn in which the player may choose the Position now. Refused when the player may not. */
export const turnToPlace = (state: PlayingGame, playerId: string, nowMs?: number): PlacingTurn => {
  const turn = placingTurnOf(unpausedTableOf(state));

  if (turn.playerId !== playerId) {
    return refuse('not-your-turn');
  }

  if (nowMs !== undefined && turn.clock && isOver(turn.clock, nowMs)) {
    return refuse('time-over');
  }

  return turn;
};

/** Refused with `bad-position` when the Timeline of the Active player has no such Position. */
export const checkPosition = (state: PlayingGame, position: number): void => {
  if (!positionsOf(activePlayer(state).timeline).includes(position)) {
    refuse('bad-position');
  }
};

/** Refused with `bad-position` when the player confirmed no Selection. */
export const confirmedPosition = ({ table }: PlayingGame): number =>
  placingTurnOf(table).position ?? refuse('bad-position');

export const select = (state: PlayingGame, playerId: string, position: number, nowMs?: number): PlayingGame => {
  const turn = turnToPlace(state, playerId, nowMs);
  checkPosition(state, position);

  return turn.position === null ? withTurn(state, { ...turn, selection: position }) : refuse('already-confirmed');
};

export const toConfirmedSelection = (state: PlayingGame, position: number): PlayingGame => {
  const turn = placingTurnOf(state.table);
  const phone = activePlayer(state).phone;

  return withTurn(state, {
    ...turn,
    position,
    selection: position,
    ask: turn.position === null && phone ? 'open' : turn.ask,
  });
};

export const confirmSelection = (
  state: PlayingGame,
  playerId: string,
  position: number,
  nowMs?: number,
): PlayingGame => {
  turnToPlace(state, playerId, nowMs);
  checkPosition(state, position);

  return toConfirmedSelection(state, position);
};

/** `mode: 'voice'` carries no text. */
export type GivenAnswer = Answer & { mode?: AnswerMode };

/**
 * Counts as TAK when the ask step is open. The verdict stays open; the reveal follows. Takes also the place between
 * two Cards of the same year: a game saved by an older version can have it as its Confirmed selection.
 */
export const giveAnswer = (
  state: PlayingGame,
  playerId: string,
  position: number,
  typed: GivenAnswer = { title: '', artist: '' },
  nowMs?: number,
): PlayingGame => {
  const turn = turnToPlace(state, playerId, nowMs);

  if (!isOnTimeline(activePlayer(state).timeline, position)) {
    return refuse('bad-position');
  }

  const mode = typed.mode ?? 'type';
  const title = mode === 'voice' ? '' : typed.title.trim();
  const artist = mode === 'voice' ? '' : typed.artist.trim();

  return withTurn(state, {
    ...turn,
    position,
    ask: turn.ask === 'open' ? 'yes' : turn.ask,
    answer: { title, artist, mode, verdict: 'pending', tokenGranted: false },
  });
};

const settleAnswer = (state: PlayingGame, turn: AnsweredTurn, verdict: Exclude<Verdict, 'pending'>): PlayingGame => {
  const tokenGranted = verdict === 'given' && activePlayer(state).tokens < MAX_TOKENS;

  return withTurn(tokenGranted ? changePlayer(state, turn.playerId, (player) => addTokens(player, 1)) : state, {
    ...turn,
    answer: { ...turn.answer, verdict, tokenGranted },
  });
};

/**
 * Refused unless the turn is revealed. `accepted` also works after a "no" (the player said NIE, or the host said "Nie"):
 * the player can get the Token once. A "no" needs an open verdict.
 */
export const judgeAnswer = (state: PlayingGame, accepted: boolean): PlayingGame => {
  const { turn } = state.table;

  if (turn.step !== 'revealed') {
    return refuse('not-revealed');
  }

  if (!turn.answer) {
    return refuse('no-answer');
  }

  const { verdict } = turn.answer;

  if (verdict === 'given' || (verdict === 'none' && !accepted)) {
    return refuse('verdict-decided');
  }

  return settleAnswer(state, turn, accepted ? 'given' : 'none');
};

/** What a Turn takes to its next step. The Clock of the last step ends. */
export const forNextStep = ({ id, playerId, card, problem, durationMs }: Turn) => ({
  id,
  playerId,
  card,
  problem,
  durationMs,
  clock: null,
});

export const reveal = (state: PlayingGame): PlayingGame => {
  const { table } = state;
  const { turn } = table;

  if (turn.step === 'revealed' || turn.position === null || !turn.answer) {
    return refuse('not-your-turn');
  }

  const { position, card, ask, answer } = turn;
  const { steals, thief: windowThief } = turn.step === 'stealing' ? turn : { steals: [], thief: null };
  const isTimedOut = !!windowThief && !steals.some(({ playerId }) => playerId === windowThief.playerId);
  const timeline = activePlayer(state).timeline;
  const right = placementIsRight(timeline, position, card.year);
  const thief = right
    ? undefined
    : steals.find(
        (confirmed) =>
          findPlayer(state, confirmed.playerId) && placementIsRight(timeline, confirmed.position, card.year),
      );
  const addCard = (player: Player): Player =>
    right
      ? {
          ...player,
          timeline: insertAt(player.timeline, position, card),
          stats: { ...player.stats, right: player.stats.right + 1 },
        }
      : {
          ...player,
          timeline: insertSorted(player.timeline, card),
          stats: { ...player.stats, steals: player.stats.steals + 1 },
        };
  const receiverId = right ? turn.playerId : thief?.playerId;
  const revealed: AnsweredTurn = {
    ...forNextStep(turn),
    step: 'revealed',
    outcome: right ? 'right' : 'wrong',
    position,
    ask,
    answer,
    steals,
    stolenBy: thief?.playerId ?? null,
    timedOutThief: isTimedOut ? windowThief.playerId : null,
    cover: null,
    autoAdvanceStopped: false,
  };
  const placed: PlayingGame = {
    ...(receiverId ? changePlayer(state, receiverId, addCard) : state),
    table: {
      ...table,
      droppedCards: right || thief ? table.droppedCards : [...table.droppedCards, card],
      turn: revealed,
    },
  };

  return answer.mode === 'type' && checkAnswer(answer, card).correct ? settleAnswer(placed, revealed, 'given') : placed;
};

/** The Turn revealed with no Position and no Answer. `ended`: nobody plays on, so no Auto-advance starts. */
export const endedTurn = (turn: Turn, outcome: UnansweredTurn['outcome']): UnansweredTurn => ({
  ...forNextStep(turn),
  step: 'revealed',
  outcome,
  position: null,
  ask: null,
  answer: null,
  cover: null,
  autoAdvanceStopped: outcome === 'ended',
});
