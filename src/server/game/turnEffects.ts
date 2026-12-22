import type { MusicProblem, SpeakerDevice } from '../../shared/music';
import { createBackgroundMusic, type BackgroundPlay } from '../music/backgroundMusic';
import { MusicError, type MusicPlayer } from '../music/musicPlayer';
import type { ChangeGame, GameDocument } from './gameStore';
import type { GameState } from './state';
import { setCover, setDuration, setProblem, skipUnavailable } from './turn';
import { keepDrawn } from './undo';

export const MAX_SKIPS = 5;
const MS_PER_S = 1_000;

type TurnEffectsOptions = {
  game: GameDocument;
  changeGame: ChangeGame;
  player: MusicPlayer;
  speaker: () => Promise<SpeakerDevice>;
  revealVolume: () => Promise<number>;
  quietVolume: () => Promise<number>;
  cover: (spotifyId: string) => Promise<string | null>;
  /** The Spotify ids of the Background music. */
  backgroundSongs: () => Promise<readonly string[]>;
  random: () => number;
  /** False: no new Background music song starts (no TV is open). */
  canPlayBackground: () => boolean;
};

const problemOf = (error: unknown): MusicProblem => {
  if (error instanceof MusicError) {
    return error.code;
  }

  console.error('[music-party] music call failed:', error instanceof Error ? error.message : error);

  return 'failed';
};

/** The speaker calls of the game. They run one after another, in the order they are made. */
export const createTurnEffects = ({
  game,
  changeGame,
  player,
  speaker,
  revealVolume,
  quietVolume,
  cover,
  backgroundSongs,
  random,
  canPlayBackground,
}: TurnEffectsOptions) => {
  let tail: Promise<unknown> = Promise.resolve();

  const serial = <T>(effect: () => Promise<T>): Promise<T> => {
    const result = tail.then(effect);
    tail = result.catch(() => undefined);

    return result;
  };

  const playable = (table: GameState['table']) => (table?.paused ? undefined : table?.turn);

  const playNow = async (anyStep = false): Promise<void> => {
    for (let attempt = 0; attempt <= MAX_SKIPS; attempt += 1) {
      const { table, settings } = await game.get();
      const turn = playable(table);

      if (!turn || (!anyStep && turn.step !== 'placing')) {
        return;
      }

      const { spotifyId } = turn.card;

      try {
        const device = await speaker();

        if (!playable((await game.get()).table)) {
          return;
        }

        if (device.supportsVolume) {
          await player.setVolume(await (turn.step === 'revealed' ? revealVolume() : quietVolume()), device.id);
        }

        const durationMs = await player.play(`spotify:track:${spotifyId}`, device.id, settings.songStart * MS_PER_S);

        if (turn.problem || turn.durationMs !== durationMs) {
          await changeGame((state) => setDuration(setProblem(state, spotifyId, null), spotifyId, durationMs));
        }

        return;
      } catch (error) {
        const problem = problemOf(error);

        if (problem !== 'song-unavailable' || attempt === MAX_SKIPS) {
          await changeGame((state) => setProblem(state, spotifyId, problem));

          return;
        }

        const { after } = await changeGame((state) => keepDrawn(state, skipUnavailable(state, spotifyId)));

        if (after.table?.turn.card.spotifyId === spotifyId) {
          return;
        }
      }
    }
  };

  const revealNow = async (): Promise<void> => {
    const turn = (await game.get()).table?.turn;

    if (!turn || turn.step !== 'revealed') {
      return;
    }

    const { spotifyId } = turn.card;

    try {
      const device = await speaker();
      const now = playable((await game.get()).table);

      if (now?.step !== 'revealed' || now.card.spotifyId !== spotifyId) {
        return;
      }

      if (device.supportsVolume) {
        await player.setVolume(await revealVolume(), device.id);
      }
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, spotifyId, problem));
    }

    const url = await cover(spotifyId);

    if (url) {
      await changeGame((state) => setCover(state, spotifyId, url));
    }
  };

  const levelNow = async (): Promise<void> => {
    const turn = playable((await game.get()).table);

    if (!turn || turn.step === 'revealed') {
      return;
    }

    const { spotifyId } = turn.card;

    try {
      const device = await speaker();

      if (device.supportsVolume) {
        await player.setVolume(await quietVolume(), device.id);
      }
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, spotifyId, problem));
    }
  };

  const setSpeakerPaused = (paused: boolean) => async (): Promise<void> => {
    const turn = (await game.get()).table?.turn;

    try {
      const device = await speaker();
      await (paused ? player.pause(device.id) : player.resume(device.id));

      if (turn?.problem) {
        await changeGame((state) => setProblem(state, turn.card.spotifyId, null));
      }
    } catch (error) {
      const problem = problemOf(error);

      if (turn) {
        await changeGame((state) => setProblem(state, turn.card.spotifyId, problem));
      }
    }
  };

  const seekNow = async (deltaMs: number): Promise<void> => {
    const turn = playable((await game.get()).table);

    if (!turn) {
      return;
    }

    const { spotifyId } = turn.card;

    try {
      await player.seekBy(deltaMs, (await speaker()).id);
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, spotifyId, problem));
    }
  };

  const isGameRunning = async (): Promise<boolean> => (await game.get()).phase === 'playing';

  const playBackgroundNow = async (spotifyId: string): Promise<BackgroundPlay> => {
    if (!canPlayBackground() || (await isGameRunning())) {
      return 'silent';
    }

    try {
      const device = await speaker();

      if (await isGameRunning()) {
        return 'silent';
      }

      if (device.supportsVolume) {
        await player.setVolume(await quietVolume(), device.id);
      }

      return await player.play(`spotify:track:${spotifyId}`, device.id);
    } catch (error) {
      if (error instanceof MusicError) {
        return 'silent';
      }

      throw error;
    }
  };

  const backgroundMusic = createBackgroundMusic({
    songs: backgroundSongs,
    play: (spotifyId) => serial(() => playBackgroundNow(spotifyId)),
    random,
    canPlay: canPlayBackground,
  });

  const stopBackgroundNow = async (): Promise<void> => {
    try {
      if (canPlayBackground() || (await isGameRunning())) {
        return;
      }

      backgroundMusic.stop();
      await player.pause((await speaker()).id);
    } catch (error) {
      if (error instanceof MusicError) {
        console.error('[music-party] background music stop failed:', error.code);

        return;
      }

      problemOf(error);
    }
  };

  return {
    backgroundMusic,
    /** Stops the Background music and pauses the speaker, only while no TV is open and no game runs. Never throws. */
    stopBackgroundMusic: () => serial(stopBackgroundNow),
    seekTurn: (deltaMs: number) => serial(() => seekNow(deltaMs)),
    playTurn: () => serial(() => playNow()),
    replaySong: () => serial(() => playNow(true)),
    levelTurn: () => serial(levelNow),
    /** The host's retry after a music problem: the reveal on a revealed Turn, else the song. */
    retryTurn: () => serial(async () => ((await game.get()).table?.turn.step === 'revealed' ? revealNow() : playNow())),
    revealTurn: () => serial(revealNow),
    pauseTurn: () => serial(setSpeakerPaused(true)),
    resumeTurn: () => serial(setSpeakerPaused(false)),
  };
};

export type TurnEffects = ReturnType<typeof createTurnEffects>;
