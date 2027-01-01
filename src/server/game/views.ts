import { createHash } from 'crypto';

import type {
  HostDataVersions,
  NextView,
  TvView,
  PlayerView,
  PlayerWithSpends,
  PlayingHostSheetView,
  PublicCard,
  PublicPlayer,
  RemovedView,
  RevealedTurnView,
  StealWindow,
  TableView,
  TurnView,
} from '../../shared/game';
import { clockView } from './clock';
import { isFrozen, timeLeft } from './deadline';
import { targetReached } from './ending';
import { canOmitSong } from './hostActions';
import { whoComesNext } from './nextTurn';
import { findPlayer } from './players';
import { clockMs } from './settings';
import { spendsOf } from './spendRules';
import type { Card, GameState, Player, PlayingGame, RevealedTurn, StartedGame, StealingTurn, Turn } from './state';
import { hasPassed } from './stealWindow';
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

const cardKeyOf = (turn: Turn): string =>
  createHash('sha256').update(turn.id).digest('base64url').slice(0, CARD_KEY_LENGTH);

const stealView = (
  { table, players }: StartedGame,
  { stealWindow, steals, thief }: StealingTurn,
  nowMs: number,
): StealWindow => ({
  remainingMs: timeLeft(stealWindow, nowMs),
  frozen: table.paused || isFrozen(stealWindow),
  durationMs: stealWindow.ms,
  confirmedSelections: steals,
  thief,
  passed: players.filter((player) => hasPassed(table, player)).map(({ id }) => id),
});

const revealedTurnView = (turn: RevealedTurn, nowMs: number): RevealedTurnView => {
  const everyOutcome = {
    playerId: turn.playerId,
    cardKey: cardKeyOf(turn),
    step: turn.step,
    confirmedSelection: null,
    selection: null,
    steal: null,
    clock: clockView(turn.clock, nowMs),
    ask: turn.ask,
  };
  const everyReveal = { turnId: turn.id, card: publicCard(turn.card), cover: turn.cover };

  if (turn.position === null) {
    const { outcome, position, answer } = turn;

    return {
      ...everyOutcome,
      position,
      reveal: { ...everyReveal, outcome, answer, steals: [], stolenBy: null, timedOutThief: null },
    };
  }

  const { outcome, position, answer, steals, stolenBy, timedOutThief } = turn;

  return { ...everyOutcome, position, reveal: { ...everyReveal, outcome, answer, steals, stolenBy, timedOutThief } };
};

const turnView = (state: StartedGame, nowMs: number): TurnView => {
  const { turn } = state.table;

  switch (turn.step) {
    case 'placing':
      return {
        playerId: turn.playerId,
        cardKey: cardKeyOf(turn),
        step: turn.step,
        position: null,
        confirmedSelection: turn.position,
        selection: turn.position === null ? turn.selection : null,
        steal: null,
        clock: clockView(turn.clock, nowMs),
        ask: turn.ask,
        reveal: null,
      };
    case 'stealing':
      return {
        playerId: turn.playerId,
        cardKey: cardKeyOf(turn),
        step: turn.step,
        position: turn.position,
        confirmedSelection: null,
        selection: null,
        steal: stealView(state, turn, nowMs),
        clock: clockView(turn.clock, nowMs),
        ask: turn.ask,
        reveal: null,
      };
    case 'revealed':
      return revealedTurnView(turn, nowMs);
  }
};

const tableView = (state: StartedGame, nowMs: number, lastRound: boolean): TableView => {
  const { paused, turnSkip, round, target, order, collections, lastTrade, tieBreak } = state.table;

  return {
    paused,
    turnSkip,
    round,
    target,
    order,
    collections,
    turn: turnView(state, nowMs),
    trade: lastTrade && { id: lastTrade.id, playerId: lastTrade.playerId, card: publicCard(lastTrade.card) },
    lastRound,
    tieBreak,
  };
};

const nextView = (state: PlayingGame): NextView => {
  const coming = whoComesNext(state, state.table, state.table.turnIndex + 1);

  return coming.kind === 'turn' ? { kind: 'turn', playerId: coming.playerId } : { kind: coming.kind };
};

const tvTurn = ({ table: { turn } }: StartedGame) => ({
  turnId: turn.id,
  problem: turn.problem,
  songDurationMs: turn.durationMs,
  revealedSpotifyId: turn.step === 'revealed' ? (turn.card.sources.spotifyId ?? null) : null,
});

type UnsavedData = {
  /** Says which players are Away players now. */
  isAway: (playerId: string) => boolean;
  songPlayId: string | null;
  hostDataVersions: HostDataVersions;
};

const NOTHING_UNSAVED: UnsavedData = {
  isAway: () => false,
  songPlayId: null,
  hostDataVersions: { collections: '', music: '' },
};

/** `unsaved`: what the hub knows and the saved game does not. */
export const tvView = (
  state: GameState,
  nowMs: number = Date.now(),
  { isAway, songPlayId, hostDataVersions }: UnsavedData = NOTHING_UNSAVED,
): TvView => {
  const everyPhase = {
    undo: nextUndo(state),
    players: state.players.map((player) => ({ ...playerWithSpends(state, player, nowMs), away: isAway(player.id) })),
    target: state.target,
    settings: state.settings,
    hostDataVersions,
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
        songPlayId: null,
        revealedSpotifyId: null,
        standings: null,
        next: null,
        canOmitSong: false,
        introId: state.introId,
      };
    case 'playing':
      return {
        ...everyPhase,
        ...tvTurn(state),
        songPlayId,
        phase: 'playing',
        table: tableView(state, nowMs, targetReached(state)),
        standings: null,
        next: nextView(state),
        canOmitSong: canOmitSong(state),
        introId: null,
      };
    case 'ended':
      return {
        ...everyPhase,
        ...tvTurn(state),
        songPlayId,
        phase: 'ended',
        table: tableView(state, nowMs, false),
        standings: state.result,
        next: null,
        canOmitSong: false,
        introId: null,
      };
  }
};

const playingHostSheetView = (state: PlayingGame, hostDataVersions: HostDataVersions): PlayingHostSheetView => ({
  turnId: state.table.turn.id,
  undo: nextUndo(state),
  next: nextView(state),
  canOmitSong: canOmitSong(state),
  settings: state.settings,
  hostDataVersions,
});

/**
 * `{ removed: true }` for a removed player, undefined for an unknown one. A phone never gets the music problem: the host
 * fixes it. Only the Phone host gets `hostDataVersions`; the default is for a view with no stream.
 */
export const playerView = (
  state: GameState,
  playerId: string,
  {
    nowMs = Date.now(),
    hostDataVersions = NOTHING_UNSAVED.hostDataVersions,
  }: { nowMs?: number; hostDataVersions?: HostDataVersions } = {},
): PlayerView | RemovedView | undefined => {
  const me = findPlayer(state, playerId);

  if (!me) {
    return state.removed.some(({ id }) => id === playerId) ? { removed: true } : undefined;
  }

  const isPhoneHost = state.settings.phoneHost === playerId;
  const everyPhase = {
    answerMode: state.settings.answerMode,
    answerMs: clockMs(state, 'answerStep'),
    target: state.target,
    times: state.settings.times,
    me: playerWithSpends(state, me, nowMs),
    players: state.players.map(publicPlayer),
  };

  switch (state.phase) {
    case 'lobby':
      return {
        ...everyPhase,
        phase: 'lobby',
        table: null,
        standings: null,
        selection: null,
        phoneHost: isPhoneHost ? { settings: state.settings, hostDataVersions, introId: state.introId } : null,
      };

    case 'playing': {
      const { turn } = state.table;

      return {
        ...everyPhase,
        phase: 'playing',
        table: tableView(state, nowMs, targetReached(state)),
        standings: null,
        selection: turn.playerId === playerId && turn.step === 'placing' ? turn.selection : null,
        phoneHost: isPhoneHost ? playingHostSheetView(state, hostDataVersions) : null,
      };
    }

    case 'ended':
      return {
        ...everyPhase,
        phase: 'ended',
        table: tableView(state, nowMs, false),
        standings: state.result,
        selection: null,
        phoneHost: isPhoneHost ? { undo: nextUndo(state) } : null,
      };
  }
};
