import { createHash } from 'crypto';

import type {
  NextView,
  TvView,
  PlayerView,
  PlayerWithSpends,
  PublicCard,
  PublicPlayer,
  RemovedView,
  StealWindow,
  TableView,
} from '../../shared/game';
import { clockView } from './clock';
import { isFrozen, timeLeft } from './deadline';
import { targetReached } from './ending';
import { whoComesNext } from './nextTurn';
import { findPlayer } from './players';
import { clockMs } from './settings';
import { spendsOf } from './spendRules';
import type { Card, GameState, Player, Table, Turn } from './state';
import { nextUndo } from './undo';

const CARD_KEY_LENGTH = 16;

const publicCard = ({ title, artist, year }: Card): PublicCard => ({ title, artist, year });

const publicPlayer = ({ id, name, color, avatar, phone, tokens, timeline, stats }: Player): PublicPlayer => ({
  id,
  name,
  color,
  avatar,
  phone,
  tokens,
  timeline: timeline.map(publicCard),
  stats,
});

const playerWithSpends = (state: GameState, player: Player, nowMs: number): PlayerWithSpends => ({
  ...publicPlayer(player),
  ...spendsOf(state, player.id, nowMs),
});

const stealWindow = (turn: Turn, paused: boolean, nowMs: number): StealWindow | null =>
  turn.step === 'stealing' && turn.stealWindow
    ? {
        remainingMs: timeLeft(turn.stealWindow, nowMs),
        frozen: paused || isFrozen(turn.stealWindow),
        durationMs: turn.stealWindow.ms,
        confirmedSelections: turn.steals,
        thief: turn.thief,
        passed: turn.passed,
      }
    : null;

const cardKeyOf = (turn: Turn): string =>
  createHash('sha256').update(turn.id).digest('base64url').slice(0, CARD_KEY_LENGTH);

const tableView = (
  { paused, turnSkip, round, target, order, collections, turn, lastTrade, tieBreak }: Table,
  nowMs: number,
  lastRound: boolean,
): TableView => ({
  paused,
  turnSkip,
  round,
  target,
  order,
  collections,
  turn: {
    playerId: turn.playerId,
    cardKey: cardKeyOf(turn),
    step: turn.step,
    position: turn.step === 'placing' ? null : turn.position,
    confirmedSelection: turn.step === 'placing' ? turn.position : null,
    selection: turn.step === 'placing' && turn.position === null ? turn.selection : null,
    steal: stealWindow(turn, paused, nowMs),
    clock: clockView(turn, nowMs),
    ask: turn.ask,
    reveal:
      turn.step === 'revealed' && turn.outcome
        ? {
            turnId: turn.id,
            card: publicCard(turn.card),
            cover: turn.cover,
            outcome: turn.outcome,
            answer: turn.answer,
            steals: turn.steals,
            stolenBy: turn.stolenBy,
          }
        : null,
  },
  trade: lastTrade && { id: lastTrade.id, playerId: lastTrade.playerId, card: publicCard(lastTrade.card) },
  lastRound,
  tieBreak,
});

const tableOfView = (state: GameState, nowMs: number): TableView | null =>
  state.table && tableView(state.table, nowMs, state.phase === 'playing' && targetReached(state));

const nextView = (state: GameState): NextView | null => {
  if (state.phase !== 'playing' || !state.table) {
    return null;
  }

  const coming = whoComesNext(state, state.table, state.table.turnIndex + 1);

  return coming.kind === 'turn' ? { kind: 'turn', playerId: coming.playerId } : { kind: coming.kind };
};

type UnsavedData = {
  /** Says which players are Away players now. */
  isAway: (playerId: string) => boolean;
  songPlayId: string | null;
};

/** `unsaved`: what the hub knows and the saved game does not. */
export const tvView = (
  state: GameState,
  nowMs: number = Date.now(),
  { isAway, songPlayId }: UnsavedData = { isAway: () => false, songPlayId: null },
): TvView => ({
  phase: state.phase,
  undo: nextUndo(state),
  players: state.players.map((player) => ({ ...playerWithSpends(state, player, nowMs), away: isAway(player.id) })),
  table: tableOfView(state, nowMs),
  turnId: state.table ? state.table.turn.id : null,
  problem: state.table?.turn.problem ?? null,
  songDurationMs: state.table?.turn.durationMs ?? null,
  songPlayId,
  revealedSpotifyId: state.table?.turn.step === 'revealed' ? state.table.turn.card.spotifyId : null,
  target: state.target,
  settings: state.settings,
  standings: state.result,
  next: nextView(state),
});

/** `{ removed: true }` for a removed player, undefined for an unknown one. A phone never gets the music problem: the host fixes it. */
export const playerView = (
  state: GameState,
  playerId: string,
  nowMs: number = Date.now(),
): PlayerView | RemovedView | undefined => {
  const me = findPlayer(state, playerId);

  if (!me) {
    return state.removed.some(({ id }) => id === playerId) ? { removed: true } : undefined;
  }

  return {
    phase: state.phase,
    answerMode: state.settings.answerMode,
    answerMs: clockMs(state, 'answerStep'),
    target: state.target,
    times: state.settings.times,
    me: playerWithSpends(state, me, nowMs),
    players: state.players.map(publicPlayer),
    table: tableOfView(state, nowMs),
    standings: state.result,
    selection:
      state.phase === 'playing' && state.table?.turn.playerId === playerId && state.table.turn.step === 'placing'
        ? state.table.turn.selection
        : null,
    phoneHost:
      state.settings.phoneHost === playerId
        ? {
            turnId: state.table ? state.table.turn.id : null,
            undo: nextUndo(state),
            next: nextView(state),
            settings: state.settings,
          }
        : null,
  };
};
