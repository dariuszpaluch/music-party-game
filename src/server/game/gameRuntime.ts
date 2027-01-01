import type { Song } from '../../shared/collections';
import { createDeckLoader } from '../collections/deckLoader';
import type { Kv } from '../core';
import type { MusicBackend } from '../music/musicPlayer';
import type { MusicSettingsDocument } from '../music/musicSettings';
import { createSongCovers } from '../music/songCovers';
import { createSongFiles, type ReadCover, type ReadTags } from '../music/songFiles';
import { createSpeaker } from '../music/speaker';
import { createTvSource } from '../music/tvSource';
import { createHub } from '../realtime/hub';
import type { PlayHistory } from '../songs/playHistory';
import { drawnCards } from './cardsInPlay';
import { settleGame } from './clock';
import { createClockTimer, type ClockTimer } from './clockTimer';
import { endGame } from './ending';
import type { Log } from './gameLog';
import { createChangeGame, createGameDocument, type ChangeGame } from './gameStore';
import { withMusic } from './musicEffect';
import { withClockOverride } from './settings';
import { turnStepOf } from './table';
import { createTurnEffects } from './turnEffects';

export const NO_TV_GRACE_MS = 10_000;

type GuardChange = (change: typeof endGame) => typeof endGame;

export type GameRuntimeOptions = {
  store: Kv;
  log: Log;
  /** Null: no Spotify source. Then only Song files play, and the app asks Spotify for nothing. */
  music: MusicBackend | null;
  musicSettings: MusicSettingsDocument;
  /** Folder with the Song files. Default: none, no Song plays from a file. */
  musicDir?: string;
  /** Default: no Song file has tags. */
  readTags?: ReadTags;
  /** Default: no Song file has a cover. */
  readCover?: ReadCover;
  /** The Songs of the picked Collections, without the Switched-off songs. */
  pickedSongs: () => Promise<Song[]>;
  /** Every Song of the Collections, picked or not, without the Switched-off songs. */
  switchedOnSongs: () => Promise<Song[]>;
  switchedOff: () => Promise<string[]>;
  playHistory: Pick<PlayHistory, 'addSong' | 'finishGame'>;
  /** The covers on Spotify. `clear` forgets the cached ones: they are Spotify data, which a game must not keep after it ends. */
  covers: ((spotifyId: string) => Promise<string | null>) & { clear?: () => void };
  /** Fixed length of the Steal window in ms; 0 = no window. A function is read at each change. Default: the "steal window" setting. */
  stealMs?: number | (() => number);
  /** Fixed length of every turn clock (the Selection, the Answer step) in ms. Default: the settings. */
  clockMs?: number;
  /** How long a phone may hold no stream before its player is an Away player, in ms. Default: a minute. */
  awayAfterMs?: number;
  /** In ms. */
  now: () => number;
  /** Gets the clock timer: the e2e server moves `now` to a deadline, then calls `sync` to end the clock at once. */
  onClockTimer?: (clockTimer: ClockTimer) => void;
};

/**
 * Runs a game around the rules. The streams, the speaker, the change of the game and the clock timer need each other,
 * so they are created here together. The saved game goes on only after `startSavedGame`.
 */
export const createGameRuntime = ({
  store,
  log,
  music,
  musicSettings,
  musicDir,
  readTags = async () => ({}),
  readCover,
  pickedSongs,
  switchedOnSongs,
  switchedOff,
  playHistory,
  covers,
  stealMs,
  clockMs,
  awayAfterMs,
  now,
  onClockTimer,
}: GameRuntimeOptions) => {
  const game = createGameDocument(store);
  let noTvTimeout: ReturnType<typeof setTimeout> | undefined;
  let isStopped = false;

  const hub = createHub({
    now,
    log,
    awayAfterMs,
    songFile: () => tvSource?.current() ?? null,
    onTvLeft: () => tvSource?.tvLeft(),
    onLastTvLeft: () => {
      if (isStopped) {
        return;
      }

      clearTimeout(noTvTimeout);
      noTvTimeout = setTimeout(() => void speaker.stopBackgroundMusic(), NO_TV_GRACE_MS).unref();
    },
  });

  const songFiles = musicDir === undefined ? undefined : createSongFiles({ dir: musicDir, readTags, readCover });

  const tvSource =
    songFiles === undefined
      ? undefined
      : createTvSource({
          findFile: songFiles.find,
          openTvs: hub.openTvs,
          onChange: hub.showSongFile,
        });

  const speaker = createSpeaker({
    music,
    settings: musicSettings,
    fileSource: tvSource,
    turnStep: async () => turnStepOf(await game.get()),
    backgroundSongs: async () => (await pickedSongs()).map(({ sources }) => sources),
    random: Math.random,
    canPlayBackground: hub.hasTv,
  });

  const saveGame = createChangeGame(game, hub, log);

  const saveChange: ChangeGame = async (change) => {
    const played = await saveGame(change);
    const { before, after } = played;

    if (before.phase !== 'lobby' && after.phase === 'lobby') {
      await playHistory
        .finishGame(drawnCards(before).map(({ songId }) => songId))
        .catch((error: unknown) => console.error('[music-party] saving the play history failed', error));
    }

    return played;
  };

  const changeWithClock: ChangeGame = async (change) => {
    const lengths = { stealMs: typeof stealMs === 'function' ? stealMs() : stealMs, clockMs };
    const played = await saveChange((state) => withClockOverride(lengths, () => settleGame(change(state), now())));
    await clockTimer.sync();

    return played;
  };

  const deckLoader = createDeckLoader({
    game,
    saveChange,
    songs: switchedOnSongs,
    switchedOff,
    songData: music ? music.track : async () => null,
    songFileData: songFiles?.data ?? (async () => null),
    afterUnplayable: playHistory.addSong,
  });
  const changeWithoutMusic = deckLoader.keepCardsReady(changeWithClock);
  const songCovers = createSongCovers({
    fileCover: songFiles?.cover ?? (async () => null),
    spotifyCover: music ? covers : async () => null,
  });
  const effects = createTurnEffects({
    game,
    changeGame: changeWithoutMusic,
    speaker,
    covers: songCovers,
    onSongPlay: hub.showNewSongPlay,
  });
  const changeGame = withMusic(changeWithoutMusic, effects);

  const clockTimer = createClockTimer({ game, changeGame, now });
  onClockTimer?.(clockTimer);

  const forgetSpotifyData = songCovers.clear;

  const endGameAndForget = async (guard: GuardChange = (change) => change): Promise<void> => {
    await changeGame(guard(endGame));
    forgetSpotifyData();
  };

  return {
    game,
    hub,
    /** Undefined without `musicDir`. */
    tvSource,
    speaker,
    /** Only for the host's music commands: `changeGame` and `endGame` play the music of a change. */
    effects,
    deckLoader,
    /**
     * The one way to change the game. Resolves after the music of the change. Only a change that draws a Card waits for
     * one that still loads, and is refused with `spotify-failed` when Spotify keeps failing.
     */
    changeGame,
    /** Goes back to the Lobby and forgets the Spotify data. Refuses in the Lobby. `guard` can refuse it in the change. */
    endGame: endGameAndForget,
    songCovers,
    /** Drops the covers of the last game, also those from Song files. */
    forgetSpotifyData,
    /**
     * Call once at start-up: the clocks of a saved game run again, and a game that has ended goes back to the
     * Lobby. A saved Reveal gets its cover again.
     */
    startSavedGame: async (): Promise<void> => {
      const { after } = await changeGame((state) => state);

      if (after.phase === 'ended') {
        await endGameAndForget();
      }

      if (after.phase === 'lobby') {
        forgetSpotifyData();
      }

      if (after.phase === 'playing') {
        await effects.loadCover();
      }
    },
    /** Stops the Clock and the Background music. Call it before the streams close: a TV that leaves after it starts nothing. */
    stop: (): void => {
      clockTimer.stop();
      isStopped = true;
      clearTimeout(noTvTimeout);
      speaker.backgroundMusic.stop();
    },
  };
};

export type GameRuntime = ReturnType<typeof createGameRuntime>;
