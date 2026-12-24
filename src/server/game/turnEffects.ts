import type { MusicProblem } from '../../shared/music';
import { MusicError } from '../music/musicPlayer';
import type { Speaker } from '../music/speaker';
import type { ChangeGame, GameDocument } from './gameStore';
import { setCover, setDuration, setProblem, skipUnavailable } from './musicResults';
import type { GameState, Turn } from './state';
import { turnOf } from './table';
import { keepDrawn } from './undo';

export const MAX_SKIPS = 5;
const MS_PER_S = 1_000;

type TurnEffectsOptions = {
  game: GameDocument;
  /** Saves what the speaker or Spotify said. The speaker queue waits for it, so it must not wait for a Card. */
  changeGame: ChangeGame;
  /** Swaps a Song that Spotify cannot play, only in the placing step. It may wait for the next Card. */
  changeWithNextCard: ChangeGame;
  speaker: Pick<Speaker, 'playTurnMusic' | 'backgroundMusic'>;
  cover: (spotifyId: string) => Promise<string | null>;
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
export const createTurnEffects = ({ game, changeGame, changeWithNextCard, speaker, cover }: TurnEffectsOptions) => {
  const playable = (state: GameState): Turn | null =>
    state.phase === 'playing' && !state.table.paused ? state.table.turn : null;

  const playNow = async (findDevice: FindDevice, anyStep = false): Promise<void> => {
    for (let attempt = 0; attempt <= MAX_SKIPS; attempt += 1) {
      const state = await game.get();
      const turn = playable(state);

      if (!turn || (!anyStep && turn.step !== 'placing')) {
        return;
      }

      const { spotifyId } = turn.card;
      speaker.backgroundMusic.stop();

      try {
        const device = await findDevice();

        if (playable(await game.get())?.card.spotifyId !== spotifyId) {
          return;
        }

        const reportedMs = await device.play(`spotify:track:${spotifyId}`, state.settings.songStart * MS_PER_S);
        const durationMs = reportedMs ?? turn.durationMs;

        if (turn.problem || turn.durationMs !== durationMs) {
          await changeGame((current) => setDuration(setProblem(current, spotifyId, null), spotifyId, durationMs));
        }

        return;
      } catch (error) {
        const problem = problemOf(error);

        if (problem !== 'song-unavailable' || attempt === MAX_SKIPS) {
          await changeGame((current) => setProblem(current, spotifyId, problem));

          return;
        }

        const canSwap = turnOf(await game.get())?.step === 'placing';
        const { after } = await (canSwap ? changeWithNextCard : changeGame)((current) =>
          current.phase === 'playing' ? keepDrawn(current, skipUnavailable(current, spotifyId)) : current,
        );

        if (turnOf(after)?.card.spotifyId === spotifyId) {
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
      const now = playable(await game.get());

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

  const levelNow = async (findDevice: FindDevice): Promise<void> => {
    const turn = playable(await game.get());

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
        const problem = problemOf(error);

        if (turn) {
          await changeGame((state) => setProblem(state, turn.card.spotifyId, problem));
        }
      }
    };

  const seekNow = async (findDevice: FindDevice, deltaMs: number): Promise<void> => {
    const turn = playable(await game.get());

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
    /** The host's retry after a Music problem. After the Reveal it also loads a missing cover. */
    retryTurn: () =>
      speaker.playTurnMusic(async (findDevice) => {
        await playNow(findDevice, true);
        await loadCover();
      }),
    revealTurn: () => speaker.playTurnMusic(revealNow),
    pauseTurn: () => speaker.playTurnMusic(setSpeakerPaused(true)),
    resumeTurn: () => speaker.playTurnMusic(setSpeakerPaused(false)),
  };
};

export type TurnEffects = ReturnType<typeof createTurnEffects>;
