import express from 'express';
import { z } from 'zod';

import type { Song } from '../../shared/collections';
import { ANSWER_MAX_LENGTH, ANSWER_MODES, MAX_TARGET, MIN_TARGET, MOVES } from '../../shared/game';
import { SEEK_STEP_MS } from '../../shared/music';
import type { createDeckLoader } from '../collections/deckLoader';
import { parseWith } from '../core';
import type { MusicBackend } from '../music/musicPlayer';
import { requirePlayer, playerKeyOf } from '../player/playerRoutes';
import type { SwitchedOffSongs } from '../songs/switchedOffSongs';
import { answerAsk } from './ask';
import { stopAutoAdvance } from './clock';
import { endGame, setTarget } from './ending';
import type { ChangeGame, GameDocument } from './gameStore';
import { omitSong, repeatTurn, requirePhoneless, setPaused } from './hostActions';
import { refuse } from './refusal';
import { setSettings } from './settings';
import { skip, trade } from './spend';
import { songStartSchema, clockSettingSchema, type GameState } from './state';
import { claimSteal, endIfAllPassed, endSteal, passSteal, startSteal, steal } from './steal';
import { judgeAnswer, giveAnswer, type GivenAnswer, next, confirmSelection, select, start, tableOf } from './turn';
import type { createTurnEffects } from './turnEffects';
import { recordUndo, undoLast } from './undo';

const typed = z.string().trim().max(ANSWER_MAX_LENGTH).default('');
const givenAnswerSchema = z.object({
  position: z.number().int().min(0),
  title: typed,
  artist: typed,
  mode: z.enum(ANSWER_MODES).default('type'),
});
const positionSchema = z.object({ position: z.number().int().min(0) });
const askSchema = z.object({ knows: z.boolean() });
const targetSchema = z.object({ target: z.number().int().min(MIN_TARGET).max(MAX_TARGET) });
const settingsSchema = z.object({
  times: z
    .object({
      selection: clockSettingSchema,
      answerVoice: clockSettingSchema,
      answerType: clockSettingSchema,
      steal: clockSettingSchema,
      thiefSelection: clockSettingSchema,
      autoAdvance: clockSettingSchema,
    })
    .partial()
    .optional(),
  answerMode: z.enum(ANSWER_MODES).optional(),
  songStart: songStartSchema.optional(),
});
const undoSchema = z.object({ move: z.enum(MOVES), depth: z.number().int().min(1) });
const turnSchema = z.object({ turnId: z.string() });
const optionalTurnSchema = turnSchema.partial();
const hostPositionSchema = turnSchema.extend({ position: z.number().int().min(0) });
const hostGivenAnswerSchema = turnSchema.extend(givenAnswerSchema.shape);
const hostThiefSchema = turnSchema.extend({ playerId: z.string() });
const hostStealSchema = hostThiefSchema.extend({ position: z.number().int().min(0) });
const tradeSchema = z.object({ playerId: z.string() });
const verdictSchema = z.object({ accepted: z.boolean(), turnId: z.string() });

type GameRouteOptions = {
  game: GameDocument;
  changeGame: ChangeGame;
  endGameChange: ChangeGame;
  music: MusicBackend;
  speakerPicked: () => Promise<boolean>;
  buildGameDeck: (random: () => number) => Promise<{ cards: Song[]; names: string[] }>;
  deckLoader: Pick<ReturnType<typeof createDeckLoader>, 'prepare' | 'progress' | 'forget'>;
  switchedOffSongs: SwitchedOffSongs;
  effects: ReturnType<typeof createTurnEffects>;
  now: () => number;
  stealMs?: number | (() => number);
  random: () => number;
};

/** Each move answers 204 after the state is saved and the music is done. A music failure shows in the TV view, never as an error answer. */
export const createGameRoutes = ({
  game,
  changeGame,
  endGameChange,
  music,
  speakerPicked,
  buildGameDeck,
  deckLoader,
  switchedOffSongs,
  effects,
  now,
  stealMs,
  random,
}: GameRouteOptions) => {
  const windowMs = (): number | undefined => (typeof stealMs === 'function' ? stealMs() : stealMs);
  const giveAnswerAndOpenWindow = (
    state: GameState,
    playerId: string,
    position: number,
    answer: GivenAnswer,
    nowMs?: number,
  ): GameState =>
    recordUndo(
      state,
      'answer',
      playerId,
      startSteal(giveAnswer(state, playerId, position, answer, nowMs), now(), windowMs()),
    );

  const host = express.Router();
  let starting = false;
  host.post('/game/start', async (_req, res) => {
    if (starting) {
      refuse('already-started');
    }

    starting = true;

    try {
      const state = await game.get();

      if (state.phase !== 'lobby') {
        refuse('already-started');
      }

      if (!state.players.length) {
        refuse('no-players');
      }

      if (!(await music.connected())) {
        refuse('not-connected');
      }

      if (!(await speakerPicked())) {
        refuse('no-speaker');
      }

      const { cards, names } = await buildGameDeck(random);
      await deckLoader.forget();
      const { dealt, upcoming } = await deckLoader.prepare(cards, state.players.length);
      const startCardsMissing = async (): Promise<number> => (await game.get()).players.length + 1 - dealt.length;

      while ((await startCardsMissing()) > 0 && upcoming.length) {
        const more = await deckLoader.prepare(
          cards.filter(({ spotifyId }) => upcoming.includes(spotifyId)),
          await startCardsMissing(),
        );
        dealt.push(...more.dealt);
        upcoming.splice(0, upcoming.length, ...more.upcoming);
      }

      await changeGame((current) => {
        const started = start(current, { cards: dealt, collections: names, random });

        return started.table ? { ...started, table: { ...started.table, upcoming } } : started;
      });
      await effects.playTurn();
      res.status(204).end();
    } finally {
      starting = false;
    }
  });
  host.get('/game/loading', (_req, res) => void res.json({ progress: deckLoader.progress() }));
  host.post('/game/target', async (req, res) => {
    const { target } = parseWith(targetSchema, req.body);
    await changeGame((state) => setTarget(state, target));
    res.status(204).end();
  });
  host.post('/game/settings', async (req, res) => {
    const change = parseWith(settingsSchema, req.body);
    await changeGame((state) => setSettings(state, change));
    res.status(204).end();
  });
  host.post('/game/next', async (req, res) => {
    const { turnId } = parseWith(optionalTurnSchema, req.body ?? {});
    let moved = true;
    const after = await changeGame((state) => {
      const stale = turnId !== undefined && (state.phase !== 'playing' || tableOf(state).turn.id !== turnId);
      moved = !stale;

      return stale ? state : recordUndo(state, 'next', null, next(state));
    });

    if (moved) {
      await (after.phase === 'ended' ? effects.pauseTurn() : effects.playTurn());
    }

    res.status(204).end();
  });
  host.post('/game/stop-auto-advance', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    await changeGame((state) =>
      state.phase !== 'playing' || tableOf(state).turn.id !== turnId ? state : stopAutoAdvance(state),
    );
    res.status(204).end();
  });
  host.post('/game/end-game', async (_req, res) => {
    if ((await game.get()).phase === 'playing') {
      await effects.pauseTurn();
    }

    await endGameChange(endGame);
    await deckLoader.forget();
    res.status(204).end();
  });
  host.post('/game/verdict', async (req, res) => {
    const { accepted, turnId } = parseWith(verdictSchema, req.body);
    await changeGame((state) => {
      const { turn } = tableOf(state);

      if (turn.step === 'revealed' && turn.id !== turnId) {
        refuse('stale-turn');
      }

      return recordUndo(state, 'verdict', turn.playerId, judgeAnswer(state, accepted));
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
  host.post('/game/omit-song', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    let spotifyId = '';
    await changeGame((state) => {
      const { turn } = tableOf(state);
      spotifyId = turn.card.spotifyId;

      if (turn.id !== turnId) {
        refuse('stale-turn');
      }

      return recordUndo(state, 'omit-song', null, omitSong(state));
    });
    await switchedOffSongs.add(spotifyId);
    await effects.playTurn();
    res.status(204).end();
  });
  host.post('/game/repeat-turn', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    await changeGame((state) => {
      if (tableOf(state).turn.id !== turnId) {
        refuse('stale-turn');
      }

      return recordUndo(state, 'repeat-turn', null, repeatTurn(state));
    });
    await effects.playTurn();
    res.status(204).end();
  });
  host.post('/game/seek', async (_req, res) => {
    if ((await game.get()).table?.paused) {
      refuse('paused');
    }

    await effects.seekTurn(SEEK_STEP_MS);
    res.status(204).end();
  });

  const checkTurnId = (state: GameState, turnId: string): void => {
    if (tableOf(state).turn.id !== turnId) {
      refuse('stale-turn');
    }
  };

  const hostTurn = (state: GameState, turnId: string): void => {
    checkTurnId(state, turnId);
    requirePhoneless(state, tableOf(state).turn.playerId);
  };

  host.post('/game/host-play/confirm', async (req, res) => {
    const { turnId, position } = parseWith(hostPositionSchema, req.body);
    await changeGame((state) => {
      hostTurn(state, turnId);

      return confirmSelection(state, tableOf(state).turn.playerId, position);
    });
    res.status(204).end();
  });
  host.post('/game/host-play/answer', async (req, res) => {
    const { turnId, position, title, artist, mode } = parseWith(hostGivenAnswerSchema, req.body);
    const after = await changeGame((state) => {
      hostTurn(state, turnId);

      return giveAnswerAndOpenWindow(state, tableOf(state).turn.playerId, position, { title, artist, mode });
    });

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  host.post('/game/host-play/steal/claim', async (req, res) => {
    const { turnId, playerId } = parseWith(hostThiefSchema, req.body);
    await changeGame((state) => {
      checkTurnId(state, turnId);
      requirePhoneless(state, playerId);

      return recordUndo(state, 'steal', playerId, claimSteal(state, playerId, now()));
    });
    res.status(204).end();
  });
  host.post('/game/host-play/steal', async (req, res) => {
    const { turnId, playerId, position } = parseWith(hostStealSchema, req.body);
    const after = await changeGame((state) => {
      checkTurnId(state, turnId);
      requirePhoneless(state, playerId);

      return recordUndo(state, 'steal', playerId, steal(state, playerId, position, now()));
    });

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  host.post('/game/host-play/end-steal', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    await changeGame((state) => {
      checkTurnId(state, turnId);

      return recordUndo(state, 'reveal', null, endSteal(state));
    });
    await effects.revealTurn();
    res.status(204).end();
  });
  host.post('/game/host-play/trade', async (req, res) => {
    const { playerId } = parseWith(tradeSchema, req.body);
    await changeGame((state) => {
      requirePhoneless(state, playerId);

      return recordUndo(state, 'trade', playerId, trade(state, playerId));
    });
    res.status(204).end();
  });
  host.post('/game/undo', async (req, res) => {
    const expected = parseWith(undoSchema, req.body);
    let before: { spotifyId?: string; step?: string; ended: boolean } = { ended: false };
    let switchOn: string | undefined;
    const after = await changeGame((state) => {
      const last = state.undo.at(-1);
      switchOn = last?.move === 'omit-song' ? last.snapshot.table?.turn.card.spotifyId : undefined;
      before = {
        spotifyId: state.table?.turn.card.spotifyId,
        step: state.table?.turn.step,
        ended: state.phase === 'ended',
      };

      return undoLast(state, now(), expected);
    });

    if (switchOn) {
      await switchedOffSongs.remove(switchOn);
    }

    const turn = after.table?.turn;
    const sameSong = !!turn && turn.card.spotifyId === before.spotifyId && !before.ended;

    if (!sameSong) {
      await effects.replaySong();
    } else if (turn.step === 'revealed') {
      await effects.revealTurn();
    } else if (before.step === 'revealed') {
      await effects.levelTurn();
    }

    if (!sameSong && turn?.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  host.post('/game/replay-song', async (_req, res) => {
    if ((await game.get()).table?.paused) {
      refuse('paused');
    }

    await effects.replaySong();
    res.status(204).end();
  });
  host.post('/game/retry', async (_req, res) => {
    if ((await game.get()).table?.paused) {
      refuse('paused');
    }

    const step = (await game.get()).table?.turn.step;
    await (step === 'revealed' ? effects.revealTurn() : effects.playTurn());
    res.status(204).end();
  });

  const player = express.Router();
  player.post('/player/select', async (req, res) => {
    const { position } = parseWith(positionSchema, req.body);
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    await changeGame((state) => select(state, id, position, now()));
    res.status(204).end();
  });
  player.post('/player/confirm', async (req, res) => {
    const { position } = parseWith(positionSchema, req.body);
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    await changeGame((state) => confirmSelection(state, id, position, now()));
    res.status(204).end();
  });
  player.post('/player/ask', async (req, res) => {
    const { knows } = parseWith(askSchema, req.body);
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    const after = await changeGame((state) =>
      recordUndo(state, knows ? 'ask-yes' : 'ask-no', id, answerAsk(state, id, knows, now(), windowMs())),
    );

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  player.post('/player/answer', async (req, res) => {
    const { position, title, artist, mode } = parseWith(givenAnswerSchema, req.body);
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    const after = await changeGame((state) =>
      giveAnswerAndOpenWindow(state, id, position, { title, artist, mode }, now()),
    );

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  player.post('/player/steal/claim', async (req, res) => {
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    await changeGame((state) => recordUndo(state, 'steal', id, claimSteal(state, id, now())));
    res.status(204).end();
  });
  player.post('/player/steal/pass', async (req, res) => {
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    const after = await changeGame((state) => {
      const passed = passSteal(state, id, now());

      return recordUndo(state, 'pass', id, endIfAllPassed(passed));
    });

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  player.post('/player/steal', async (req, res) => {
    const { position } = parseWith(positionSchema, req.body);
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    const after = await changeGame((state) => recordUndo(state, 'steal', id, steal(state, id, position, now())));

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  player.post('/player/skip', async (req, res) => {
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    await changeGame((state) => recordUndo(state, 'skip', id, skip(state, id)));
    await effects.playTurn();
    res.status(204).end();
  });
  player.post('/player/trade', async (req, res) => {
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    await changeGame((state) => recordUndo(state, 'trade', id, trade(state, id)));
    res.status(204).end();
  });

  return { host, player };
};
