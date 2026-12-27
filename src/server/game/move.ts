import type { Move } from '../../shared/game';
import { answerAsk } from './ask';
import { finishClocks, stopAutoAdvance, type ClockEnd } from './clock';
import { omitSong, requirePhoneless } from './hostActions';
import { next } from './nextTurn';
import { findPlayer } from './players';
import { refuse } from './refusal';
import { skip, trade } from './spend';
import type { GameState, PlayingGame, StartedGame } from './state';
import { claimSteal, endSteal, passSteal, selectSteal, startSteal, steal } from './steal';
import { playingGame } from './table';
import { confirmSelection, giveAnswer, type GivenAnswer, judgeAnswer, select } from './turn';
import { recordUndo } from './undo';

/** The host plays for a Phoneless player. `turnId` names the Turn the host saw. */
type ByHost = { by: 'host'; turnId: string };

/**
 * A Move of a phone, of the host or of a clock. A host `confirm` or `answer` plays for the active player, who must be a
 * Phoneless player; a host `claim-steal`, `steal` or `trade` plays for `playerId`, who must be a Phoneless player.
 * `by: 'host'` skips the clock check of a Position choice. `next` with no `turnId` acts on the current Turn.
 */
export type MoveInput =
  | { kind: 'select'; playerId: string; position: number }
  | ({ kind: 'confirm'; position: number } & ({ by: 'player'; playerId: string } | ByHost))
  | ({ kind: 'answer'; position: number; answer: GivenAnswer } & ({ by: 'player'; playerId: string } | ByHost))
  | { kind: 'ask'; playerId: string; knows: boolean }
  | ({ kind: 'claim-steal'; playerId: string } & ({ by: 'player' } | ByHost))
  | { kind: 'select-steal'; playerId: string; position: number }
  | ({ kind: 'steal'; playerId: string; position: number } & ({ by: 'player' } | ByHost))
  | { kind: 'pass'; playerId: string }
  | { kind: 'skip'; playerId: string }
  | { kind: 'trade'; playerId: string; by: 'player' | 'host' }
  | { kind: 'reveal'; turnId: string }
  | { kind: 'verdict'; turnId: string; accepted: boolean }
  | { kind: 'next'; turnId?: string }
  | { kind: 'stop-auto-advance'; turnId: string }
  | { kind: 'omit-song'; turnId: string }
  | { kind: 'clock-end' };

/**
 * What a host click with the `turnId` of another Turn does. `refuse`: `stale-turn`. `ignore`: nothing changes and the
 * click is a success, also when no game runs.
 */
export type StaleTurn = 'refuse' | 'ignore';

type KindNamingTurn<M> = M extends { kind: infer K } ? ('turnId' extends keyof M ? K : never) : never;

export const STALE_TURN: Readonly<Record<KindNamingTurn<MoveInput>, StaleTurn>> = {
  confirm: 'refuse',
  answer: 'refuse',
  'claim-steal': 'refuse',
  steal: 'refuse',
  reveal: 'refuse',
  'omit-song': 'refuse',
  verdict: 'refuse',
  next: 'ignore',
  'stop-auto-advance': 'ignore',
};

/** The follow-on rule of an undo step: it runs after the rule, in the same undo step. */
const FOLLOW_ON: Partial<Record<Move, (state: PlayingGame, nowMs: number) => PlayingGame>> = {
  answer: startSteal,
  'ask-no': startSteal,
};

type Played = { state: StartedGame; undo: Move | null; playerId: string | null };

const gameToPlayIn = (state: GameState, move: MoveInput): PlayingGame | null => {
  if (move.kind === 'clock-end') {
    return state.phase === 'playing' ? state : null;
  }

  if (!('turnId' in move) || move.turnId === undefined) {
    return playingGame(state);
  }

  if (STALE_TURN[move.kind] === 'ignore') {
    return state.phase === 'playing' && state.table.turn.id === move.turnId ? state : null;
  }

  const game = playingGame(state);

  if (game.table.turn.id !== move.turnId) {
    refuse('stale-turn');
  }

  return game;
};

const phonelessActive = (state: PlayingGame): string => {
  const { playerId } = state.table.turn;
  requirePhoneless(state, playerId);

  return playerId;
};

const forPhoneless = (state: GameState, move: { by: 'player' | 'host'; playerId: string }): string => {
  if (move.by === 'host') {
    requirePhoneless(state, move.playerId);
  }

  return move.playerId;
};

const CLOCK_END_UNDO: Readonly<Record<ClockEnd, Move | null>> = {
  stealWindow: 'reveal',
  selectionTaken: null,
  selection: 'reveal',
  ask: 'ask-no',
  answerStep: 'answer',
  thiefSelection: 'steal',
  autoAdvance: 'next',
};

/** The undo step of a Steal names the Thief. A Thief who left has no name at the table. */
const clockPlayer = (state: PlayingGame, ended: ClockEnd): string => {
  const { turn } = state.table;
  const thief = ended === 'thiefSelection' && turn.step === 'stealing' ? turn.thief : null;

  return thief && findPlayer(state, thief.playerId) ? thief.playerId : turn.playerId;
};

const playClockEnd = (state: PlayingGame, nowMs: number): Played => {
  const due = finishClocks(state, nowMs);

  if (!due) {
    return { state, undo: null, playerId: null };
  }

  const undo = CLOCK_END_UNDO[due.ended];
  const playerId = undo === 'next' ? null : clockPlayer(state, due.ended);

  return { state: due.state, undo, playerId };
};

const playRule = (state: PlayingGame, move: MoveInput, nowMs: number): Played => {
  switch (move.kind) {
    case 'select':
      return { state: select(state, move.playerId, move.position, nowMs), undo: null, playerId: move.playerId };

    case 'confirm': {
      const playerId = move.by === 'host' ? phonelessActive(state) : move.playerId;
      const at = move.by === 'host' ? undefined : nowMs;

      return { state: confirmSelection(state, playerId, move.position, at), undo: null, playerId };
    }

    case 'answer': {
      const playerId = move.by === 'host' ? phonelessActive(state) : move.playerId;
      const at = move.by === 'host' ? undefined : nowMs;

      return { state: giveAnswer(state, playerId, move.position, move.answer, at), undo: 'answer', playerId };
    }

    case 'ask': {
      const { playerId, knows } = move;

      return { state: answerAsk(state, playerId, knows, nowMs), undo: knows ? 'ask-yes' : 'ask-no', playerId };
    }

    case 'claim-steal': {
      const playerId = forPhoneless(state, move);

      return { state: claimSteal(state, playerId, nowMs), undo: 'steal', playerId };
    }

    case 'select-steal': {
      const { playerId, position } = move;

      return { state: selectSteal(state, { playerId, position, nowMs }), undo: null, playerId };
    }

    case 'steal': {
      const playerId = forPhoneless(state, move);

      return { state: steal(state, playerId, move.position, nowMs), undo: 'steal', playerId };
    }

    case 'pass':
      return { state: passSteal(state, move.playerId, nowMs), undo: 'pass', playerId: move.playerId };

    case 'skip':
      return { state: skip(state, move.playerId), undo: 'skip', playerId: move.playerId };

    case 'trade':
      return { state: trade(state, move.playerId), undo: 'trade', playerId: move.playerId };

    case 'reveal':
      return { state: endSteal(state), undo: 'reveal', playerId: null };

    case 'verdict': {
      const { playerId } = state.table.turn;

      return { state: judgeAnswer(state, move.accepted), undo: 'verdict', playerId };
    }

    case 'next':
      return { state: next(state), undo: 'next', playerId: null };

    case 'stop-auto-advance':
      return { state: stopAutoAdvance(state), undo: null, playerId: null };

    case 'omit-song':
      return { state: omitSong(state), undo: 'omit-song', playerId: null };

    case 'clock-end':
      return playClockEnd(state, nowMs);
  }
};

/**
 * Plays one Move: the stale-turn check of a host click, the rule, its follow-on rule (`FOLLOW_ON`), then its undo
 * step. A stale click that `STALE_TURN` ignores returns `state` itself. A host Trade first checks that the player is a
 * Phoneless player, in every phase. Throws a `Refusal` when a rule says no. Call it
 * inside `changeGame`, which applies the test clock lengths.
 */
export const playMove = (state: GameState, move: MoveInput, nowMs: number): GameState => {
  if (move.kind === 'trade') {
    forPhoneless(state, move);
  }

  const game = gameToPlayIn(state, move);

  if (!game) {
    return state;
  }

  const played = playRule(game, move, nowMs);
  const followOn = played.undo && FOLLOW_ON[played.undo];
  const followed = followOn && played.state.phase === 'playing' ? followOn(played.state, nowMs) : played.state;

  return played.undo ? recordUndo(game, played.undo, played.playerId, followed) : followed;
};
