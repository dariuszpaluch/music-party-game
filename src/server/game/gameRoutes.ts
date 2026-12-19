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
import { endGame, setTarget } from './ending';
import type { ChangeGame, GameDocument } from './gameStore';
import { setPaused } from './hostActions';
import { playMove } from './move';
import { refuse } from './refusal';
import { setSettings } from './settings';
import { songStartSchema, clockSettingSchema } from './state';
import { start } from './turn';
import type { createTurnEffects } from './turnEffects';
import { undoLast } from './undo';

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
  random,
}: GameRouteOptions) => {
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
    let before = await game.get();
    const after = await changeGame((state) => {
      before = state;

      return playMove(state, { kind: 'next', turnId }, now());
    });

    if (after.phase !== before.phase || after.table?.turn.id !== before.table?.turn.id) {
      await (after.phase === 'ended' ? effects.pauseTurn() : effects.playTurn());
    }

    res.status(204).end();
  });
  host.post('/game/stop-auto-advance', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    await changeGame((state) => playMove(state, { kind: 'stop-auto-advance', turnId }, now()));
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
    await changeGame((state) => playMove(state, { kind: 'verdict', accepted, turnId }, now()));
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
      spotifyId = state.table?.turn.card.spotifyId ?? '';

      return playMove(state, { kind: 'omit-song', turnId }, now());
    });
    await switchedOffSongs.add(spotifyId);
    await effects.playTurn();
    res.status(204).end();
  });
  host.post('/game/repeat-turn', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    await changeGame((state) => playMove(state, { kind: 'repeat-turn', turnId }, now()));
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

  host.post('/game/host-play/confirm', async (req, res) => {
    const { turnId, position } = parseWith(hostPositionSchema, req.body);
    await changeGame((state) => playMove(state, { kind: 'confirm', position, by: 'host', turnId }, now()));
    res.status(204).end();
  });
  host.post('/game/host-play/answer', async (req, res) => {
    const { turnId, position, title, artist, mode } = parseWith(hostGivenAnswerSchema, req.body);
    const after = await changeGame((state) =>
      playMove(state, { kind: 'answer', position, answer: { title, artist, mode }, by: 'host', turnId }, now()),
    );

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  host.post('/game/host-play/steal/claim', async (req, res) => {
    const { turnId, playerId } = parseWith(hostThiefSchema, req.body);
    await changeGame((state) => playMove(state, { kind: 'claim-steal', playerId, by: 'host', turnId }, now()));
    res.status(204).end();
  });
  host.post('/game/host-play/steal', async (req, res) => {
    const { turnId, playerId, position } = parseWith(hostStealSchema, req.body);
    const after = await changeGame((state) =>
      playMove(state, { kind: 'steal', playerId, position, by: 'host', turnId }, now()),
    );

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  host.post('/game/host-play/end-steal', async (req, res) => {
    const { turnId } = parseWith(turnSchema, req.body);
    await changeGame((state) => playMove(state, { kind: 'reveal', turnId }, now()));
    await effects.revealTurn();
    res.status(204).end();
  });
  host.post('/game/host-play/trade', async (req, res) => {
    const { playerId } = parseWith(tradeSchema, req.body);
    await changeGame((state) => playMove(state, { kind: 'trade', playerId, by: 'host' }, now()));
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
    await changeGame((state) => playMove(state, { kind: 'select', playerId: id, position }, now()));
    res.status(204).end();
  });
  player.post('/player/confirm', async (req, res) => {
    const { position } = parseWith(positionSchema, req.body);
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    await changeGame((state) => playMove(state, { kind: 'confirm', playerId: id, position, by: 'player' }, now()));
    res.status(204).end();
  });
  player.post('/player/ask', async (req, res) => {
    const { knows } = parseWith(askSchema, req.body);
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    const after = await changeGame((state) => playMove(state, { kind: 'ask', playerId: id, knows }, now()));

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  player.post('/player/answer', async (req, res) => {
    const { position, title, artist, mode } = parseWith(givenAnswerSchema, req.body);
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    const after = await changeGame((state) =>
      playMove(state, { kind: 'answer', playerId: id, position, answer: { title, artist, mode }, by: 'player' }, now()),
    );

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  player.post('/player/steal/claim', async (req, res) => {
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    await changeGame((state) => playMove(state, { kind: 'claim-steal', playerId: id, by: 'player' }, now()));
    res.status(204).end();
  });
  player.post('/player/steal/pass', async (req, res) => {
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    const after = await changeGame((state) => playMove(state, { kind: 'pass', playerId: id }, now()));

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  player.post('/player/steal', async (req, res) => {
    const { position } = parseWith(positionSchema, req.body);
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    const after = await changeGame((state) =>
      playMove(state, { kind: 'steal', playerId: id, position, by: 'player' }, now()),
    );

    if (after.table?.turn.step === 'revealed') {
      await effects.revealTurn();
    }

    res.status(204).end();
  });
  player.post('/player/skip', async (req, res) => {
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    await changeGame((state) => playMove(state, { kind: 'skip', playerId: id }, now()));
    await effects.playTurn();
    res.status(204).end();
  });
  player.post('/player/trade', async (req, res) => {
    const { id } = requirePlayer(await game.get(), playerKeyOf(req));
    await changeGame((state) => playMove(state, { kind: 'trade', playerId: id, by: 'player' }, now()));
    res.status(204).end();
  });

  return { host, player };
};
