import { createHash } from 'crypto';

import type {
  HostSheetView,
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
import { canChangeSong } from './hostActions';
import { whoComesNext } from './nextTurn';
import { findPlayer } from './players';
import { clockMs } from './settings';
import { spendsOf } from './spendRules';
import type { Card, GameState, Player, PlayingGame, StartedGame, Table, Turn } from './state';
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
    selection: turn.step === 'placing' && turn.selection !== turn.position ? turn.selection : null,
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

const nextView = (state: PlayingGame): NextView => {
  const coming = whoComesNext(state, state.table, state.table.turnIndex + 1);

  return coming.kind === 'turn' ? { kind: 'turn', playerId: coming.playerId } : { kind: coming.kind };
};

const tvTurn = ({ table: { turn } }: StartedGame) => ({
  turnId: turn.id,
  problem: turn.problem,
  songDurationMs: turn.durationMs,
  revealedSpotifyId: turn.step === 'revealed' ? turn.card.spotifyId : null,
});

/** `isAway` says which players are Away players now: the hub knows it, the saved game does not. */
export const tvView = (
  state: GameState,
  nowMs: number = Date.now(),
  isAway: (playerId: string) => boolean = () => false,
): TvView => {
  const everyPhase = {
    undo: nextUndo(state),
    players: state.players.map((player) => ({ ...playerWithSpends(state, player, nowMs), away: isAway(player.id) })),
    target: state.target,
    settings: state.settings,
  };

  switch (state.phase) {
    case 'lobby':
      return {
        ...everyPhase,
        phase: 'lobby',
        table: null,
        turnId: null,
        problem: null,
        songDurationMs: null,
        revealedSpotifyId: null,
        standings: null,
        next: null,
        canChangeSong: false,
      };
    case 'playing':
      return {
        ...everyPhase,
        ...tvTurn(state),
        phase: 'playing',
        table: tableView(state.table, nowMs, targetReached(state)),
        standings: null,
        next: nextView(state),
        canChangeSong: canChangeSong(state),
      };
    case 'ended':
      return {
        ...everyPhase,
        ...tvTurn(state),
        phase: 'ended',
        table: tableView(state.table, nowMs, false),
        standings: state.result,
        next: null,
        canChangeSong: false,
      };
  }
};

const hostSheetView = (state: PlayingGame): HostSheetView => ({
  turnId: state.table.turn.id,
  undo: nextUndo(state),
  next: nextView(state),
  canChangeSong: canChangeSong(state),
  settings: state.settings,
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

  const everyPhase = {
    answerMode: state.settings.answerMode,
    answerMs: clockMs(state, 'answerStep'),
    me: playerWithSpends(state, me, nowMs),
    players: state.players.map(publicPlayer),
  };

  switch (state.phase) {
    case 'lobby':
      return { ...everyPhase, phase: 'lobby', table: null, standings: null, selection: null, phoneHost: null };

    case 'playing': {
      const { turn } = state.table;

      return {
        ...everyPhase,
        phase: 'playing',
        table: tableView(state.table, nowMs, targetReached(state)),
        standings: null,
        selection: turn.playerId === playerId && turn.step === 'placing' ? turn.selection : null,
        phoneHost: state.settings.phoneHost === playerId ? hostSheetView(state) : null,
      };
    }

    case 'ended':
      return {
        ...everyPhase,
        phase: 'ended',
        table: tableView(state.table, nowMs, false),
        standings: state.result,
        selection: null,
        phoneHost: null,
      };
  }
};
