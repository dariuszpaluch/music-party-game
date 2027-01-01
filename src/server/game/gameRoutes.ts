import express from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import type { Song } from '../../shared/collections';
import { ANSWER_MODES, MAX_TARGET, MIN_TARGET, MOVES } from '../../shared/game';
import { SEEK_STEP_MS } from '../../shared/music';
import { parseWith } from '../core';
import type { MusicBackend } from '../music/musicPlayer';
import type { HostActionRoutes } from '../player/hostActionRoutes';
import type { SwitchedOffSongs } from '../songs/switchedOffSongs';
import { setTarget } from './ending';
import type { GameRuntime } from './gameRuntime';
import { setPaused } from './hostActions';
import { isIntroRunning, lobbyBeforeIntro, startIntro, stopIntro } from './intro';
import { addHostMoves, createPlayerMoveRoutes } from './moveIntake';
import { Refusal, refuse } from './refusal';
import { setSettings } from './settings';
import { start } from './startGame';
import { songStartSchema, clockSettingSchema } from './state';
import { isPaused } from './table';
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
const introSchema = z.object({ introId: z.string() });
const undoSchema = z.object({ move: z.enum(MOVES), depth: z.number().int().min(1) });

type GameRouteOptions = Pick<GameRuntime, 'game' | 'changeGame' | 'endGame' | 'forgetSpotifyData' | 'effects'> & {
  deckLoader: Pick<GameRuntime['deckLoader'], 'deal' | 'progress'>;
  isSpotifyConnected: MusicBackend['connected'];
  speakerPicked: () => Promise<boolean>;
  buildGameDeck: (random?: () => number) => Promise<{ cards: Song[]; names: string[]; isSpotifyNeeded: boolean }>;
  switchedOffSongs: SwitchedOffSongs;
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
  endGame,
  forgetSpotifyData,
  isSpotifyConnected,
  speakerPicked,
  buildGameDeck,
  deckLoader,
  switchedOffSongs,
  effects,
  now,
  random,
  hostActions,
}: GameRouteOptions) => {
  addHostMoves({ hostActions, changeGame, switchedOffSongs, now });

  const buildReadyDeck = async (randomOfDeck?: () => number) => {
    const deck = await buildGameDeck(randomOfDeck);

    if (deck.isSpotifyNeeded && !(await isSpotifyConnected())) {
      refuse('not-connected');
    }

    if (deck.isSpotifyNeeded && !(await speakerPicked())) {
      refuse('no-speaker');
    }

    return deck;
  };

  hostActions.add('startIntro', async (_req, res, { guard }) => {
    lobbyBeforeIntro(await game.get());
    const { cards } = await buildReadyDeck();
    await changeGame(guard((state) => startIntro(state, cards.length)));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  let startingIntroId: string | null = null;
  hostActions.add('stopIntro', async (req, res, { guard }) => {
    const { introId } = parseWith(introSchema, req.body);
    await changeGame(
      guard((state) => {
        if (startingIntroId === introId) {
          refuse('already-started');
        }

        return stopIntro(state, introId);
      }),
    );
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('startGame', async (req, res, { guard }) => {
    const { introId } = parseWith(introSchema, req.body);
    const lobby = stopIntro(await game.get(), introId);

    if (startingIntroId === introId) {
      refuse('already-started');
    }

    startingIntroId = introId;

    try {
      if (!lobby.players.length) {
        refuse('no-players');
      }

      const { cards, names } = await buildReadyDeck(random);

      forgetSpotifyData();
      const dealt = await deckLoader.deal(cards);
      await changeGame(guard((state) => start(stopIntro(state, introId), { ...dealt, collections: names, random })));
      effects.backgroundMusic.stop();
    } catch (error) {
      if (!(error instanceof Refusal && error.message === 'not-phone-host')) {
        await changeGame((state) => (isIntroRunning(state, introId) ? stopIntro(state, introId) : state));
      }

      throw error;
    } finally {
      startingIntroId = null;
    }

    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('changeTarget', async (req, res, { guard }) => {
    const { target } = parseWith(targetSchema, req.body);
    await changeGame(guard((state) => setTarget(state, target)));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('changeSettings', async (req, res, { by, guard }) => {
    const change = parseWith(by === 'tv' ? settingsSchema : phoneHostSettingsSchema, req.body);
    await changeGame(guard((state) => setSettings(state, change)));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('endGame', async (_req, res, { guard }) => {
    await endGame(guard);
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('pause', async (_req, res, { guard }) => {
    await changeGame(guard((state) => setPaused(state, true, now())));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('resume', async (_req, res, { guard }) => {
    await changeGame(
      guard((state) => setPaused(state, false, now())),
      'resume',
    );
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('seek', async (_req, res) => {
    if (isPaused(await game.get())) {
      refuse('paused');
    }

    await effects.seekTurn(SEEK_STEP_MS);
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  hostActions.add('undo', async (req, res, { guard }) => {
    const expected = parseWith(undoSchema, req.body);
    const { before } = await changeGame(guard((state) => undoLast(state, now(), expected)));
    const undone = before.undo.at(-1);
    const switchOn = undone?.move === 'omit-song' ? undone.snapshot.table.turn.card.songId : undefined;

    if (switchOn) {
      await switchedOffSongs.remove(switchOn);
    }

    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('replaySong', async (_req, res) => {
    if (isPaused(await game.get())) {
      refuse('paused');
    }

    await effects.replaySong();
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('retry', async (_req, res) => {
    if (isPaused(await game.get())) {
      refuse('paused');
    }

    await effects.retryTurn();
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  const host = express.Router();
  host.get('/game/loading', (_req, res) => void res.json({ progress: deckLoader.progress() }));

  return { host, player: createPlayerMoveRoutes({ game, changeGame, now }) };
};
