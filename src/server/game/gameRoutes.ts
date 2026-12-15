import { parseWith } from '@home/core';
import express from 'express';
import { z } from 'zod';

import type { DeckCard, EditionCode } from '../../shared/decks';
import { ANSWER_MAX_LENGTH, ANSWER_MODES, MAX_TARGET, MIN_TARGET, UNDO_MOVES } from '../../shared/game';
import { SEEK_STEP_MS } from '../../shared/music';
import type { MusicBackend } from '../music/musicPlayer';
import { requireSeat, tokenOf } from '../player/playerRoutes';
import type { DisabledSongs } from '../songs/disabledSongs';
import { answerAsk } from './ask';
import { stopAutoNext } from './clock';
import { restart, setTarget } from './ending';
import { refuse, type ChangeGame, type GameDocument } from './gameStore';
import { disableSong, repeatTurn, requireNoPhone, setPaused } from './hostActions';
import { setSettings } from './settings';
import { skip, trade } from './spend';
import { songStartSchema, timerSchema, type Card, type GameState } from './state';
import { claimSteal, endIfAllPassed, endSteal, passSteal, startSteal, steal } from './steal';
import { judgeAnswer, lockIn, type LockInAnswer, next, pickGap, selectGap, start, tableOf } from './turn';
import type { createTurnEffects } from './turnEffects';
import { recordUndo, undoLast } from './undo';
import { turnIdOf } from './views';

const typed = z.string().trim().max(ANSWER_MAX_LENGTH).default('');
const lockInSchema = z.object({
  gap: z.number().int().min(0),
  title: typed,
  artist: typed,
  mode: z.enum(ANSWER_MODES).default('type'),
});
const gapSchema = z.object({ gap: z.number().int().min(0) });
const askSchema = z.object({ knows: z.boolean() });
const targetSchema = z.object({ target: z.number().int().min(MIN_TARGET).max(MAX_TARGET) });
const settingsSchema = z.object({
  times: z
    .object({
      gapPick: timerSchema,
      titleVoice: timerSchema,
      titleType: timerSchema,
      steal: timerSchema,
      thiefPick: timerSchema,
      autoNext: timerSchema,
    })
    .partial()
    .optional(),
  answerMode: z.enum(ANSWER_MODES).optional(),
  songStart: songStartSchema.optional(),
});
const undoSchema = z.object({ move: z.enum(UNDO_MOVES), depth: z.number().int().min(1) });
const turnSchema = z.object({ turnId: z.string() });
const optionalTurnSchema = turnSchema.partial();
const hostGapSchema = turnSchema.extend({ gap: z.number().int().min(0) });
const hostLockInSchema = turnSchema.extend(lockInSchema.shape);
const hostThiefSchema = turnSchema.extend({ playerId: z.string() });
const hostStealSchema = hostThiefSchema.extend({ gap: z.number().int().min(0) });
const tradeSchema = z.object({ playerId: z.string() });
const answerSchema = z.object({ accepted: z.boolean(), turnId: z.string() });

type GameRouteOptions = {
  game: GameDocument;
  changeGame: ChangeGame;
  music: MusicBackend;
  /** Whether the host has picked a speaker. */
  speakerPicked: () => Promise<boolean>;
  buildGameDeck: (random: () => number) => Promise<{ cards: DeckCard[]; picked: EditionCode[] }>;
  /** The songs switched off for good: the host's "Pomiń piosenkę" adds one, its undo removes it again. */
  disabledSongs: DisabledSongs;
  effects: ReturnType<typeof createTurnEffects>;
  /** Clock in ms since 1970. */
  now: () => number;
  /** Fixed length of the steal window in ms, or a function that gives it at each lock-in (tests, e2e). Default: the setting. */
  stealMs?: number | (() => number);
  random: () => number;
};

/**
 * A deck card as the game keeps it.
 * @param card - Deck card.
 * @returns the card without its editions.
 */
const toCard = ({ trackId, title, artist, year }: DeckCard): Card => ({ trackId, title, artist, year });

/**
 * The game moves: target, settings, start, "Next", restart, pause, a new song, the host's moves for a player without a phone, the answer verdict, the lock-in, skip and trade for a phone. Each answers 204 after the state
 * is saved and the music is done; a music failure shows in the host view, never as an error answer.
 * @param options - Game, music, deck builder, effects and the random function.
 * @returns `host` (mount under `/api/host`) and `player` (mount under `/api`).
 */
export const createGameRoutes = ({
  game,
  changeGame,
  music,
  speakerPicked,
  buildGameDeck,
  disabledSongs,
  effects,
  now,
  stealMs,
  random,
}: GameRouteOptions) => {
  /** The steal window a lock-in opens: the fixed or test length, or undefined for the setting. */
  const windowMs = (): number | undefined => (typeof stealMs === 'function' ? stealMs() : stealMs);
  /** The lock-in with its undo step; the steal window opens, or the reveal follows at once when nobody can steal. */
  const lockInAndOpenWindow = (
    state: GameState,
    playerId: string,
    gap: number,
    answer: LockInAnswer,
    nowMs?: number,
  ): GameState =>
    recordUndo(state, 'lock-in', playerId, startSteal(lockIn(state, playerId, gap, answer, nowMs), now(), windowMs()));

  const host = express.Router();
  host.post('/game/start', async (_req, res) => {
    const state = await game.get();
    if (state.phase !== 'lobby') refuse('already-started');
    if (!state.players.length) refuse('no-players');
    if (!(await music.connected())) refuse('not-connected');
    if (!(await speakerPicked())) refuse('no-speaker');
    const { cards, picked } = await buildGameDeck(random);
    await changeGame((current) => start(current, { cards: cards.map(toCard), editions: picked, random }));
    await effects.playTurn();
    res.status(204).end();
  });
  // The target cards of the next game (lobby only)
  host.post('/game/target', async (req, res) => {
    const { target } = parseWith(targetSchema, req.body);
    await changeGame((state) => setTarget(state, target));
    res.status(204).end();
  });
  // The clocks, the default answer mode and the song start, at any time: a running clock keeps its time
  host.post('/game/settings', async (req, res) => {
    const change = parseWith(settingsSchema, req.body);
    await changeGame((state) => setSettings(state, change));
    res.status(204).end();
  });
  // "Next" may end the game: then the music stops. A `turnId` of a turn that is already over (the auto-advance won the
  // race) is a no-op success, so the host does not see an error for a game that moved on
  host.post('/game/next', async (req, res) => {
    const { turnId } = parseWith(optionalTurnSchema, req.body ?? {});
    let moved = true;
    const after = await changeGame((state) => {
      const stale =
        turnId !== undefined && (state.phase !== 'playing' || turnIdOf(tableOf(state).turn.card.trackId) !== turnId);
      moved = !stale;
      return stale ? state : recordUndo(state, 'next', null, next(state));
    });
    if (moved) await (after.phase === 'ended' ? effects.pauseTurn() : effects.playTurn());
    res.status(204).end();
  });
  // "Zatrzymaj" on the countdown of "Następny": the game waits for the host's "Następny". Not a move to undo
  host.post('/game/stop-auto-next', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    await changeGame((state) =>
      // A click from an old reveal must not stop the next one; the auto-advance may have won the race: no error
      state.phase !== 'playing' || turnIdOf(tableOf(state).turn.card.trackId) !== turnId ? state : stopAutoNext(state),
    );
    res.status(204).end();
  });
  // "Zagraj jeszcze raz" and "Zakończ grę": back to the lobby with the same players, the music stops
  host.post('/game/restart', async (_req, res) => {
    // Before the change: the pause needs the turn, and the lobby has none
    if ((await game.get()).phase === 'playing') await effects.pauseTurn();
    await changeGame(restart);
    res.status(204).end();
  });
  // "+1 żeton" or "Nie": the host's verdict on an answer the app did not accept (spoken, empty, wrong, no time)
  host.post('/game/answer', async (req, res) => {
    const { accepted, turnId } = parseWith(answerSchema, req.body);
    await changeGame((state) => {
      const { turn } = tableOf(state);
      // A click from an old reveal must not judge the next one
      if (turn.step === 'revealed' && turnIdOf(turn.card.trackId) !== turnId) refuse('stale-turn');
      return recordUndo(state, 'answer', turn.playerId, judgeAnswer(state, accepted));
    });
    res.status(204).end();
  });
  host.post('/game/pause', async (_req, res) => {
    await changeGame((state) => setPaused(state, true, now()));
    await effects.pauseTurn();
    res.status(204).end();
  });
  host.post('/game/resume', async (_req, res) => {
    await changeGame((state) => setPaused(state, false, now()));
    await effects.resumeTurn();
    res.status(204).end();
  });
  // "Pomiń piosenkę": the song is disabled for good (every later deck leaves it out) and the player gets a new one, free
  host.post('/game/disable-song', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    let trackId = '';
    await changeGame((state) => {
      trackId = tableOf(state).turn.card.trackId;
      // A double click must not disable the song of the next turn
      if (turnIdOf(trackId) !== turnId) refuse('stale-turn');
      return recordUndo(state, 'disable', null, disableSong(state));
    });
    await disabledSongs.add(trackId);
    await effects.playTurn();
    res.status(204).end();
  });
  // "Powtórz turę": a new song for the active player, free; the old one stays enabled
  host.post('/game/repeat-turn', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    await changeGame((state) => {
      if (turnIdOf(tableOf(state).turn.card.trackId) !== turnId) refuse('stale-turn');
      return recordUndo(state, 'repeat', null, repeatTurn(state));
    });
    await effects.playTurn();
    res.status(204).end();
  });
  // "+15 s": the song of the turn jumps forward
  host.post('/game/seek', async (_req, res) => {
    if ((await game.get()).table?.paused) refuse('paused');
    await effects.seekTurn(SEEK_STEP_MS);
    res.status(204).end();
  });
  // The host plays the turn of a player without a phone in 4 steps (gap, title, steal, check). Every step is the rule of
  // a phone's move for that player's id, so the clocks, the undo steps and the answer check are the same. No `now` is
  // passed to the gap and title rules: a click that arrives before the clock timer fires is never refused as late.
  const checkTurnId = (state: GameState, turnId: string): void => {
    // A click from an old turn must not act on the next one
    if (turnIdOf(tableOf(state).turn.card.trackId) !== turnId) refuse('stale-turn');
  };
  /** The turn is the one of `turnId` and its active player has no phone. */
  const hostTurn = (state: GameState, turnId: string): void => {
    checkTurnId(state, turnId);
    requireNoPhone(state, tableOf(state).turn.playerId);
  };
  host.post('/game/host-play/pick', async (req, res) => {
    const { turnId, gap } = parseWith(hostGapSchema, req.body);
    await changeGame((state) => {
      hostTurn(state, turnId);
      return pickGap(state, tableOf(state).turn.playerId, gap);
    });
    res.status(204).end();
  });
  host.post('/game/host-play/lock-in', async (req, res) => {
    const { turnId, gap, title, artist, mode } = parseWith(hostLockInSchema, req.body);
    const after = await changeGame((state) => {
      hostTurn(state, turnId);
      return lockInAndOpenWindow(state, tableOf(state).turn.playerId, gap, { title, artist, mode });
    });
    if (after.table?.turn.step === 'revealed') await effects.revealTurn();
    res.status(204).end();
  });
  // "Kradnij za <name>": the same claim and gap pick as the phone's "Kradnę!", for a player without a phone
  host.post('/game/host-play/steal/claim', async (req, res) => {
    const { turnId, playerId } = parseWith(hostThiefSchema, req.body);
    await changeGame((state) => {
      checkTurnId(state, turnId);
      requireNoPhone(state, playerId);
      return recordUndo(state, 'steal', playerId, claimSteal(state, playerId, now()));
    });
    res.status(204).end();
  });
  host.post('/game/host-play/steal', async (req, res) => {
    const { turnId, playerId, gap } = parseWith(hostStealSchema, req.body);
    const after = await changeGame((state) => {
      checkTurnId(state, turnId);
      requireNoPhone(state, playerId);
      return recordUndo(state, 'steal', playerId, steal(state, playerId, gap, now()));
    });
    if (after.table?.turn.step === 'revealed') await effects.revealTurn();
    res.status(204).end();
  });
  // "Nikt nie kradnie" / "Odsłoń": the steal window ends now
  host.post('/game/host-play/end-steal', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    await changeGame((state) => {
      checkTurnId(state, turnId);
      return recordUndo(state, 'reveal', null, endSteal(state));
    });
    await effects.revealTurn();
    res.status(204).end();
  });
  // "3 → karta" on the row of a player without a phone
  host.post('/game/host-play/trade', async (req, res) => {
    const { playerId } = parseWith(tradeSchema, req.body);
    await changeGame((state) => {
      requireNoPhone(state, playerId);
      return recordUndo(state, 'trade', playerId, trade(state, playerId));
    });
    res.status(204).end();
  });
  // "Cofnij ruch": the game goes back to before the last move, the music to match the restored turn
  host.post('/game/undo', async (req, res) => {
    const expected = parseWith(undoSchema, req.body);
    let before: { trackId?: string; step?: string; ended: boolean } = { ended: false };
    let enable: string | undefined;
    const after = await changeGame((state) => {
      // Undoing a disable puts the song back into the list of playable songs too (the snapshot holds only the game)
      const last = state.undo.at(-1);
      enable = last?.move === 'disable' ? last.snapshot.table?.turn.card.trackId : undefined;
      before = {
        trackId: state.table?.turn.card.trackId,
        step: state.table?.turn.step,
        ended: state.phase === 'ended',
      };
      return undoLast(state, now(), expected);
    });
    if (enable) await disabledSongs.remove(enable);
    const turn = after.table?.turn;
    // The same song is still playing when the move did not touch it (a judge, a trade, a steal or a late reveal undone)
    const sameSong = !!turn && turn.card.trackId === before.trackId && !before.ended;
    if (!sameSong) await effects.replayTurn();
    else if (turn.step === 'revealed') await effects.revealTurn();
    else if (before.step === 'revealed') await effects.levelTurn();
    if (!sameSong && turn?.step === 'revealed') await effects.revealTurn();
    res.status(204).end();
  });
  // "Zagraj od nowa": the song of the turn from the start, at the volume of its step (also on a new speaker)
  host.post('/game/replay', async (_req, res) => {
    if ((await game.get()).table?.paused) refuse('paused');
    await effects.replayTurn();
    res.status(204).end();
  });
  // The host fixed the speaker (or Spotify): play the song of the turn again
  host.post('/game/retry', async (_req, res) => {
    // Retry would start the music again
    if ((await game.get()).table?.paused) refuse('paused');
    // A restart between the saved reveal and its music leaves the volume at half and no cover
    const step = (await game.get()).table?.turn.step;
    await (step === 'revealed' ? effects.revealTurn() : effects.playTurn());
    res.status(204).end();
  });

  const player = express.Router();
  // The active player taps a gap: only a selection, the TV shows it as a preview. The gap-pick timeout takes it as confirmed
  player.post('/player/select', async (req, res) => {
    const { gap } = parseWith(gapSchema, req.body);
    const { id } = requireSeat(await game.get(), tokenOf(req));
    await changeGame((state) => selectGap(state, id, gap, now()));
    res.status(204).end();
  });
  // "Zatwierdź miejsce": the title step starts (the TV shows the card there). Not a move to undo: the lock-in is
  player.post('/player/pick', async (req, res) => {
    const { gap } = parseWith(gapSchema, req.body);
    const { id } = requireSeat(await game.get(), tokenOf(req));
    await changeGame((state) => pickGap(state, id, gap, now()));
    res.status(204).end();
  });
  // "Znasz tytuł i wykonawcę?": TAK starts the title step; NIE locks the gap in with no answer and opens the steal
  // window (with nobody able to steal the reveal follows at once)
  player.post('/player/ask', async (req, res) => {
    const { knows } = parseWith(askSchema, req.body);
    const { id } = requireSeat(await game.get(), tokenOf(req));
    const after = await changeGame((state) =>
      recordUndo(state, knows ? 'ask-yes' : 'ask-no', id, answerAsk(state, id, knows, now(), windowMs())),
    );
    if (after.table?.turn.step === 'revealed') await effects.revealTurn();
    res.status(204).end();
  });
  // The lock-in opens the steal window; with nobody able to steal the reveal follows at once
  player.post('/player/lock-in', async (req, res) => {
    const { gap, title, artist, mode } = parseWith(lockInSchema, req.body);
    const { id } = requireSeat(await game.get(), tokenOf(req));
    const after = await changeGame((state) => lockInAndOpenWindow(state, id, gap, { title, artist, mode }, now()));
    if (after.table?.turn.step === 'revealed') await effects.revealTurn();
    res.status(204).end();
  });
  // "Kradnę!": the first challenger becomes the thief, the steal clock stops and the thief picks a gap in time
  player.post('/player/steal/claim', async (req, res) => {
    const { id } = requireSeat(await game.get(), tokenOf(req));
    await changeGame((state) => recordUndo(state, 'steal', id, claimSteal(state, id, now())));
    res.status(204).end();
  });
  // "Nie kradnę": final. When nobody can steal any more the reveal comes at once, as at the end of the window
  player.post('/player/steal/pass', async (req, res) => {
    const { id } = requireSeat(await game.get(), tokenOf(req));
    // One undo step for the pass and the reveal it causes: undone, the last player can still steal
    const after = await changeGame((state) => {
      const passed = passSteal(state, id, now());
      return recordUndo(state, 'pass', id, endIfAllPassed(passed));
    });
    if (after.table?.turn.step === 'revealed') await effects.revealTurn();
    res.status(204).end();
  });
  // The thief picks another gap of the active player's timeline
  player.post('/player/steal', async (req, res) => {
    const { gap } = parseWith(gapSchema, req.body);
    const { id } = requireSeat(await game.get(), tokenOf(req));
    const after = await changeGame((state) => recordUndo(state, 'steal', id, steal(state, id, gap, now())));
    // The last pick can end the window early
    if (after.table?.turn.step === 'revealed') await effects.revealTurn();
    res.status(204).end();
  });
  // Skip my song for 1 token: a new card plays from the start
  player.post('/player/skip', async (req, res) => {
    const { id } = requireSeat(await game.get(), tokenOf(req));
    await changeGame((state) => recordUndo(state, 'skip', id, skip(state, id)));
    await effects.playTurn();
    res.status(204).end();
  });
  // Trade 3 tokens for a card, on any turn: no music changes
  player.post('/player/trade', async (req, res) => {
    const { id } = requireSeat(await game.get(), tokenOf(req));
    await changeGame((state) => recordUndo(state, 'trade', id, trade(state, id)));
    res.status(204).end();
  });
  return { host, player };
};
