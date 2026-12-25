import type { MusicProblem } from '../../shared/music';
import { MusicError } from '../music/musicPlayer';
import type { Speaker } from '../music/speaker';
import type { ChangeGame, GameChange, GameDocument } from './gameStore';
import { setCover, setDuration, setProblem, skipUnavailable } from './musicResults';
import { Refusal } from './refusal';
import type { Turn } from './state';
import { turnOf } from './table';
import { keepDrawn } from './undo';

export const MAX_SKIPS = 5;
const MS_PER_S = 1_000;

type TurnEffectsOptions = {
  game: GameDocument;
  /** Must play no music. The speaker queue waits for it, also while the swap of a Song waits for the next Card. */
  changeGame: ChangeGame;
  speaker: Pick<Speaker, 'playTurnMusic' | 'backgroundMusic'>;
  cover: (spotifyId: string) => Promise<string | null>;
  /** Runs each time the song of the Turn plays from its Song start. */
  onSongPlay: () => void;
};

type FindDevice = Parameters<Parameters<Speaker['playTurnMusic']>[0]>[0];

const problemOf = (error: unknown): MusicProblem => {
  if (error instanceof MusicError) {
    return error.code;
  }

  console.error('[music-party] music call failed:', error instanceof Error ? error.message : error);

  return 'failed';
};

/** The speaker calls of the game. They run in the queue of the `speaker`. */
export const createTurnEffects = ({ game, changeGame, speaker, cover, onSongPlay }: TurnEffectsOptions) => {
  let startedSpotifyId: string | undefined;

  /** The Turn whose song may play now: not in a Pause, and not when nobody is left at the table. */
  const playableTurn = async (): Promise<Turn | null> => {
    const state = await game.get();

    return state.phase === 'playing' && !state.table.paused && state.table.order.length ? state.table.turn : null;
  };

  const swapOrShowProblem = (spotifyId: string): Promise<GameChange> =>
    changeGame((current) =>
      current.phase === 'playing' ? keepDrawn(current, skipUnavailable(current, spotifyId)) : current,
    ).catch((error: unknown) => {
      if (!(error instanceof Refusal)) {
        throw error;
      }

      return changeGame((current) => setProblem(current, spotifyId, 'song-unavailable'));
    });

  const playNow = async (findDevice: FindDevice, anyStep = false): Promise<void> => {
    for (let attempt = 0; attempt <= MAX_SKIPS; attempt += 1) {
      const turn = await playableTurn();

      if (!turn || (!anyStep && turn.step !== 'placing')) {
        return;
      }

      const { spotifyId } = turn.card;
      speaker.backgroundMusic.stop();

      try {
        const device = await findDevice();

        if ((await playableTurn())?.card.spotifyId !== spotifyId) {
          return;
        }

        const { settings } = await game.get();
        const reportedMs = await device.play(`spotify:track:${spotifyId}`, settings.songStart * MS_PER_S);
        const durationMs = reportedMs ?? turn.durationMs;
        startedSpotifyId = spotifyId;
        onSongPlay();

        if (turn.problem || turn.durationMs !== durationMs) {
          await changeGame((current) => setDuration(setProblem(current, spotifyId, null), spotifyId, durationMs));
        }

        return;
      } catch (error) {
        startedSpotifyId = undefined;
        const problem = problemOf(error);

        if (problem !== 'song-unavailable' || attempt === MAX_SKIPS) {
          await changeGame((current) => setProblem(current, spotifyId, problem));

          return;
        }

        const { before, after } = await swapOrShowProblem(spotifyId);
        const hasSwapped = turnOf(before)?.card.spotifyId === spotifyId && turnOf(after)?.card.spotifyId !== spotifyId;

        if (!hasSwapped) {
          return;
        }
      }
    }
  };

  const loadCover = async (): Promise<void> => {
    const turn = turnOf(await game.get());

    if (turn?.step !== 'revealed' || turn.cover) {
      return;
    }

    const { spotifyId } = turn.card;
    const url = await cover(spotifyId);

    if (url) {
      await changeGame((state) => setCover(state, spotifyId, url));
    }
  };

  const revealNow = async (findDevice: FindDevice): Promise<void> => {
    const turn = turnOf(await game.get());

    if (!turn || turn.step !== 'revealed') {
      return;
    }

    const { spotifyId } = turn.card;

    try {
      const device = await findDevice();
      const now = await playableTurn();

      if (now?.step !== 'revealed' || now.card.spotifyId !== spotifyId) {
        return;
      }

      await device.applyVolume();
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, spotifyId, problem));
    }

    await loadCover();
  };

  const retryNow = async (findDevice: FindDevice): Promise<void> => {
    await playNow(findDevice, true);

    if (await playableTurn()) {
      await loadCover();
    }
  };

  const levelNow = async (findDevice: FindDevice): Promise<void> => {
    const turn = await playableTurn();

    if (!turn || turn.step === 'revealed') {
      return;
    }

    const { spotifyId } = turn.card;

    try {
      await (await findDevice()).applyVolume();
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, spotifyId, problem));
    }
  };

  const setSpeakerPaused =
    (paused: boolean) =>
    async (findDevice: FindDevice): Promise<void> => {
      const turn = turnOf(await game.get());

      try {
        const device = await findDevice();
        await (paused ? device.pause() : device.resume());

        if (turn?.problem) {
          await changeGame((state) => setProblem(state, turn.card.spotifyId, null));
        }
      } catch (error) {
        startedSpotifyId = undefined;
        const problem = problemOf(error);

        if (turn) {
          await changeGame((state) => setProblem(state, turn.card.spotifyId, problem));
        }
      }
    };

  const resumeNow = async (findDevice: FindDevice): Promise<void> => {
    const hasStarted = turnOf(await game.get())?.card.spotifyId === startedSpotifyId;

    await (hasStarted ? setSpeakerPaused(false)(findDevice) : retryNow(findDevice));
  };

  const seekNow = async (findDevice: FindDevice, deltaMs: number): Promise<void> => {
    const turn = await playableTurn();

    if (!turn) {
      return;
    }

    const { spotifyId } = turn.card;

    try {
      await (await findDevice()).seekBy(deltaMs);
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, spotifyId, problem));
    }
  };

  return {
    backgroundMusic: speaker.backgroundMusic,
    seekTurn: (deltaMs: number) => speaker.playTurnMusic((findDevice) => seekNow(findDevice, deltaMs)),
    playTurn: () => speaker.playTurnMusic((findDevice) => playNow(findDevice)),
    replaySong: () => speaker.playTurnMusic((findDevice) => playNow(findDevice, true)),
    levelTurn: () => speaker.playTurnMusic(levelNow),
    /**
     * Plays the song of the Turn again after a Music problem, at any step. After the Reveal it also loads a missing
     * cover. Does nothing when the game is paused, when nobody is left or when no game runs.
     */
    retryTurn: () => speaker.playTurnMusic(retryNow),
    revealTurn: () => speaker.playTurnMusic(revealNow),
    pauseTurn: () => speaker.playTurnMusic(setSpeakerPaused(true)),
    /**
     * Resumes the speaker. Plays the song of the Turn from its start when it is not known to have started: a login or a
     * new Turn in the pause, a refused pause, a new start of the server.
     */
    resumeTurn: () => speaker.playTurnMusic(resumeNow),
  };
};

export type TurnEffects = ReturnType<typeof createTurnEffects>;
