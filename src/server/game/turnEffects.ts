import type { MusicProblem } from '../../shared/music';
import { MusicError } from '../music/musicPlayer';
import type { SongCovers } from '../music/songCovers';
import { SongOutdated, type Speaker } from '../music/speaker';
import type { ChangeGame, GameChange, GameDocument } from './gameStore';
import { setCover, setDuration, setProblem, skipUnavailable } from './musicResults';
import { Refusal } from './refusal';
import type { Turn } from './state';
import { turnOf } from './table';
import { keepDrawn } from './undo';

export const MAX_SKIPS = 5;
const MS_PER_S = 1_000;
const COVER_WAIT_MS = 500;

type TurnEffectsOptions = {
  game: GameDocument;
  /** Must play no music. The speaker queue waits for it, also while the swap of a Song waits for the next Card. */
  changeGame: ChangeGame;
  speaker: Pick<Speaker, 'playTurnMusic' | 'backgroundMusic'>;
  covers: Pick<SongCovers, 'load' | 'isGone' | 'drop'>;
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

/** The music calls of the game. They run in the queue of the `speaker`. The covers load outside it. */
export const createTurnEffects = ({ game, changeGame, speaker, covers, onSongPlay }: TurnEffectsOptions) => {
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

  const loadCoverNow = async (): Promise<void> => {
    const turn = turnOf(await game.get());

    if (turn?.step !== 'revealed' || (turn.cover && !covers.isGone(turn.cover))) {
      return;
    }

    const { songId, sources } = turn.card;
    const cover = await covers.load(sources);

    if (cover === turn.cover) {
      return;
    }

    const { after } = await changeGame((state) => {
      const now = turnOf(state);
      const hasNewCover = now?.step === 'revealed' && now.cover !== turn.cover;

      return hasNewCover ? state : setCover(state, songId, cover);
    });
    const shown = turnOf(after);

    if (cover && !(shown?.step === 'revealed' && shown.cover === cover)) {
      covers.drop(cover);
    }
  };

  const loadCover = (): Promise<void> =>
    Promise.race([
      loadCoverNow().catch((error: unknown) => console.error('[music-party] loading the cover failed:', error)),
      new Promise<void>((resolve) => void setTimeout(resolve, COVER_WAIT_MS).unref()),
    ]);

  const loadCoverUnlessPaused = async (): Promise<void> => {
    if (await playableTurn()) {
      await loadCover();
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

  const commandSong = async (command: () => Promise<void>): Promise<void> => {
    const turn = turnOf(await game.get());

    try {
      await command();
    } catch (error) {
      startedSongId = undefined;
      const problem = problemOf(error);

      if (turn) {
        await changeGame((state) => setProblem(state, turn.card.songId, problem));
      }
    }
  };

  const resumeNow = async (music: TurnMusic): Promise<void> => {
    const turn = turnOf(await game.get());

    if (turn?.card.songId !== startedSongId) {
      return playNow(music, true);
    }

    await commandSong(async () => {
      await music.resume();

      if (turn?.problem) {
        await changeGame((state) => setProblem(state, turn.card.songId, null));
      }
    });
  };

  const moveToPickedSpeakerNow = async (music: TurnMusic): Promise<void> => {
    const turn = await playableTurn();

    if (!turn) {
      return;
    }

    const isSongPlaying = turn.card.songId === startedSongId && !turn.problem;
    await (isSongPlaying ? commandSong(music.moveToSpeaker) : playNow(music, true));
    const problem = (await playableTurn())?.problem;

    if (problem) {
      throw new MusicError(problem);
    }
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

  const playForOpenedTvNow = async (music: TurnMusic): Promise<void> => {
    if ((await playableTurn())?.problem === 'no-screen') {
      await playNow(music, true);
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
    retryTurn: () => speaker.playTurnMusic((music) => playNow(music, true)).then(loadCoverUnlessPaused),
    /**
     * Moves the song of the Turn to the Speaker that the host has just picked, from where it is. A song that did not
     * start, or had a Music problem with the Speaker, plays from its start. Does nothing in a Pause and with no game.
     * Throws the `MusicError` that it also saves in the Turn.
     */
    moveToPickedSpeaker: () => speaker.playTurnMusic(moveToPickedSpeakerNow),
    /** Plays the song of the Turn, at any step, only when it had no open TV to play on. Does nothing in a Pause. */
    playForOpenedTv: () => speaker.playTurnMusic(playForOpenedTvNow),
    revealTurn: async (): Promise<void> => {
      await Promise.all([speaker.playTurnMusic(revealNow), loadCover()]);
    },
    /** Loads the cover of a revealed Turn when it is missing or no longer in memory. Never throws. */
    loadCover,
    pauseTurn: () => speaker.playTurnMusic((music) => commandSong(music.pause)),
    /**
     * Resumes the song. Plays the song of the Turn from its start when it is not known to have started: a login or a
     * new Turn in the pause, a refused pause, a new start of the server.
     */
    resumeTurn: () => speaker.playTurnMusic(resumeNow).then(loadCoverUnlessPaused),
  };
};

export type TurnEffects = ReturnType<typeof createTurnEffects>;
