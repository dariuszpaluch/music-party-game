import type { MusicProblem } from '../../shared/music';
import { MusicError } from '../music/musicPlayer';
import { SongOutdated, type Speaker } from '../music/speaker';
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

type TurnMusic = Parameters<Parameters<Speaker['playTurnMusic']>[0]>[0];

const problemOf = (error: unknown): MusicProblem => {
  if (error instanceof MusicError) {
    return error.code;
  }

  console.error('[music-party] music call failed:', error instanceof Error ? error.message : error);

  return 'failed';
};

/** The speaker calls of the game. They run in the queue of the `speaker`. */
export const createTurnEffects = ({ game, changeGame, speaker, cover, onSongPlay }: TurnEffectsOptions) => {
  let startedSongId: string | undefined;

  /** The Turn whose song may play now: not in a Pause, and not when nobody is left at the table. */
  const playableTurn = async (): Promise<Turn | null> => {
    const state = await game.get();

    return state.phase === 'playing' && !state.table.paused && state.table.order.length ? state.table.turn : null;
  };

  const swapOrShowProblem = (songId: string): Promise<GameChange> =>
    changeGame((current) =>
      current.phase === 'playing' ? keepDrawn(current, skipUnavailable(current, songId)) : current,
    ).catch((error: unknown) => {
      if (!(error instanceof Refusal)) {
        throw error;
      }

      return changeGame((current) => setProblem(current, songId, 'song-unavailable'));
    });

  const playNow = async (music: TurnMusic, anyStep = false): Promise<void> => {
    for (let attempt = 0; attempt <= MAX_SKIPS; attempt += 1) {
      const turn = await playableTurn();

      if (!turn || (!anyStep && turn.step !== 'placing')) {
        return;
      }

      const { songId } = turn.card;
      speaker.backgroundMusic.stop();

      try {
        const { settings } = await game.get();
        const reportedMs = await music.play(turn.card.sources, {
          positionMs: settings.songStart * MS_PER_S,
          checkAllowed: async () => {
            if ((await playableTurn())?.card.songId !== songId) {
              throw new SongOutdated();
            }
          },
        });
        const durationMs = reportedMs ?? turn.durationMs;
        startedSongId = songId;
        onSongPlay();

        if (turn.problem || turn.durationMs !== durationMs) {
          await changeGame((current) => setDuration(setProblem(current, songId, null), songId, durationMs));
        }

        return;
      } catch (error) {
        startedSongId = undefined;

        if (error instanceof SongOutdated) {
          return;
        }

        const problem = problemOf(error);

        if (problem !== 'song-unavailable' || attempt === MAX_SKIPS) {
          await changeGame((current) => setProblem(current, songId, problem));

          return;
        }

        const { before, after } = await swapOrShowProblem(songId);
        const hasSwapped = turnOf(before)?.card.songId === songId && turnOf(after)?.card.songId !== songId;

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

    const {
      songId,
      sources: { spotifyId },
    } = turn.card;

    if (spotifyId === undefined) {
      return;
    }

    const url = await cover(spotifyId);

    if (url) {
      await changeGame((state) => setCover(state, songId, url));
    }
  };

  const revealNow = async (music: TurnMusic): Promise<void> => {
    const turn = turnOf(await game.get());

    if (!turn || turn.step !== 'revealed') {
      return;
    }

    const { songId } = turn.card;

    try {
      await music.applyVolume(async () => {
        const now = await playableTurn();

        if (now?.step !== 'revealed' || now.card.songId !== songId) {
          throw new SongOutdated();
        }
      });
    } catch (error) {
      if (error instanceof SongOutdated) {
        return;
      }

      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, songId, problem));
    }

    await loadCover();
  };

  const retryNow = async (music: TurnMusic): Promise<void> => {
    await playNow(music, true);

    if (await playableTurn()) {
      await loadCover();
    }
  };

  const levelNow = async (music: TurnMusic): Promise<void> => {
    const turn = await playableTurn();

    if (!turn || turn.step === 'revealed') {
      return;
    }

    const { songId } = turn.card;

    try {
      await music.applyVolume();
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, songId, problem));
    }
  };

  const setSpeakerPaused =
    (paused: boolean) =>
    async (music: TurnMusic): Promise<void> => {
      const turn = turnOf(await game.get());

      try {
        await (paused ? music.pause() : music.resume());

        if (turn?.problem) {
          await changeGame((state) => setProblem(state, turn.card.songId, null));
        }
      } catch (error) {
        startedSongId = undefined;
        const problem = problemOf(error);

        if (turn) {
          await changeGame((state) => setProblem(state, turn.card.songId, problem));
        }
      }
    };

  const resumeNow = async (music: TurnMusic): Promise<void> => {
    const hasStarted = turnOf(await game.get())?.card.songId === startedSongId;

    await (hasStarted ? setSpeakerPaused(false)(music) : retryNow(music));
  };

  const seekNow = async (music: TurnMusic, deltaMs: number): Promise<void> => {
    const turn = await playableTurn();

    if (!turn) {
      return;
    }

    const { songId } = turn.card;

    try {
      await music.seekBy(deltaMs);
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, songId, problem));
    }
  };

  return {
    backgroundMusic: speaker.backgroundMusic,
    seekTurn: (deltaMs: number) => speaker.playTurnMusic((music) => seekNow(music, deltaMs)),
    playTurn: () => speaker.playTurnMusic((music) => playNow(music)),
    replaySong: () => speaker.playTurnMusic((music) => playNow(music, true)),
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
