import express from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import type { Song } from '../../shared/collections';
import { ANSWER_MODES, MAX_TARGET, MIN_TARGET, MOVES } from '../../shared/game';
import { SEEK_STEP_MS } from '../../shared/music';
import type { createDeckLoader } from '../collections/deckLoader';
import { parseWith } from '../core';
import type { MusicBackend } from '../music/musicPlayer';
import type { HostActionRoutes } from '../player/hostActionRoutes';
import type { SwitchedOffSongs } from '../songs/switchedOffSongs';
import { endGame, setTarget } from './ending';
import type { ChangeGame, GameDocument } from './gameStore';
import { setPaused } from './hostActions';
import { addHostMoves, createPlayerMoveRoutes } from './moveIntake';
import type { MusicChangeGame } from './musicEffect';
import { refuse } from './refusal';
import { setSettings } from './settings';
import { songStartSchema, clockSettingSchema } from './state';
import { start } from './turn';
import type { TurnEffects } from './turnEffects';
import { undoLast } from './undo';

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
  phoneHost: z.string().nullable().optional(),
});
const phoneHostSettingsSchema = settingsSchema.omit({ phoneHost: true }).strict();
const undoSchema = z.object({ move: z.enum(MOVES), depth: z.number().int().min(1) });

type GameRouteOptions = {
  game: GameDocument;
  changeGame: MusicChangeGame;
  endGameChange: ChangeGame;
  music: MusicBackend;
  speakerPicked: () => Promise<boolean>;
  buildGameDeck: (random: () => number) => Promise<{ cards: Song[]; names: string[] }>;
  deckLoader: Pick<ReturnType<typeof createDeckLoader>, 'deal' | 'progress'> & { forget: () => Promise<void> };
  switchedOffSongs: SwitchedOffSongs;
  /** Only for the host's music commands: Replay song, retry and seek. */
  effects: TurnEffects;
  now: () => number;
  random: () => number;
  hostActions: HostActionRoutes;
};

/**
 * Each move answers 204 after the state is saved and the music is done: `changeGame` plays the music of the change. A
 * music failure shows in the TV view, never as an error answer.
 */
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
  hostActions,
}: GameRouteOptions) => {
  const host = express.Router();
  addHostMoves({ hostActions, changeGame, switchedOffSongs, now });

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
      const dealt = await deckLoader.deal(cards);
      await changeGame((current) => start(current, { ...dealt, collections: names, random }));
      effects.backgroundMusic.stop();
      res.status(constants.HTTP_STATUS_NO_CONTENT).end();
    } finally {
      starting = false;
    }
  });
  host.get('/game/loading', (_req, res) => void res.json({ progress: deckLoader.progress() }));
  host.post('/game/target', async (req, res) => {
    const { target } = parseWith(targetSchema, req.body);
    await changeGame((state) => setTarget(state, target));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('post', '/game/settings', async (req, res, { by, guard }) => {
    const change = parseWith(by === 'tv' ? settingsSchema : phoneHostSettingsSchema, req.body);
    await changeGame(guard((state) => setSettings(state, change)));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  host.post('/game/end-game', async (_req, res) => {
    await endGameChange(endGame);
    await deckLoader.forget();
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('post', '/game/pause', async (_req, res, { guard }) => {
    await changeGame(guard((state) => setPaused(state, true, now())));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('post', '/game/resume', async (_req, res, { guard }) => {
    await changeGame(
      guard((state) => setPaused(state, false, now())),
      'resume',
    );
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  host.post('/game/seek', async (_req, res) => {
    if ((await game.get()).table?.paused) {
      refuse('paused');
    }

    await effects.seekTurn(SEEK_STEP_MS);
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  hostActions.add('post', '/game/undo', async (req, res, { guard }) => {
    const expected = parseWith(undoSchema, req.body);
    const { before } = await changeGame(guard((state) => undoLast(state, now(), expected)));
    const undone = before.undo.at(-1);
    const switchOn = undone?.move === 'omit-song' ? undone.snapshot.table?.turn.card.spotifyId : undefined;

    if (switchOn) {
      await switchedOffSongs.remove(switchOn);
    }

    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  host.post('/game/replay-song', async (_req, res) => {
    if ((await game.get()).table?.paused) {
      refuse('paused');
    }

    await effects.replaySong();
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  host.post('/game/retry', async (_req, res) => {
    if ((await game.get()).table?.paused) {
      refuse('paused');
    }

    await effects.retryTurn();
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  return { host, player: createPlayerMoveRoutes({ game, changeGame, now }) };
};
