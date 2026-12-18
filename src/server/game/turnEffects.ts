import type { MusicProblem, SpeakerDevice } from '../../shared/music';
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
  cover: (trackId: string) => Promise<string | null>;
};

const problemOf = (error: unknown): MusicProblem => {
  if (error instanceof MusicError) {
    return error.code;
  }

  console.error('[music-party] music call failed:', error instanceof Error ? error.message : error);

  return 'failed';
};

export const createTurnEffects = ({
  game,
  changeGame,
  player,
  speaker,
  revealVolume,
  quietVolume,
  cover,
}: TurnEffectsOptions) => {
  let tail: Promise<unknown> = Promise.resolve();

  const serial = (effect: () => Promise<void>): Promise<void> => {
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

      const { trackId } = turn.card;

      try {
        const device = await speaker();

        if (!playable((await game.get()).table)) {
          return;
        }

        if (device.supportsVolume) {
          await player.setVolume(await (turn.step === 'revealed' ? revealVolume() : quietVolume()), device.id);
        }

        const durationMs = await player.play(`spotify:track:${trackId}`, device.id, settings.songStart * MS_PER_S);

        if (turn.problem || turn.durationMs !== durationMs) {
          await changeGame((state) => setDuration(setProblem(state, trackId, null), trackId, durationMs));
        }

        return;
      } catch (error) {
        const problem = problemOf(error);

        if (problem !== 'track-unavailable' || attempt === MAX_SKIPS) {
          await changeGame((state) => setProblem(state, trackId, problem));

          return;
        }

        const after = await changeGame((state) => keepDrawn(state, skipUnavailable(state, trackId)));

        if (after.table?.turn.card.trackId === trackId) {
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

    const { trackId } = turn.card;

    try {
      const device = await speaker();
      const now = playable((await game.get()).table);

      if (now?.step !== 'revealed' || now.card.trackId !== trackId) {
        return;
      }

      if (device.supportsVolume) {
        await player.setVolume(await revealVolume(), device.id);
      }
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, trackId, problem));
    }

    const url = await cover(trackId);

    if (url) {
      await changeGame((state) => setCover(state, trackId, url));
    }
  };

  const levelNow = async (): Promise<void> => {
    const turn = playable((await game.get()).table);

    if (!turn || turn.step === 'revealed') {
      return;
    }

    const { trackId } = turn.card;

    try {
      const device = await speaker();

      if (device.supportsVolume) {
        await player.setVolume(await quietVolume(), device.id);
      }
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, trackId, problem));
    }
  };

  const setSpeakerPaused = (paused: boolean) => async (): Promise<void> => {
    const turn = (await game.get()).table?.turn;

    if (!turn) {
      return;
    }

    const { trackId } = turn.card;

    try {
      const device = await speaker();
      await (paused ? player.pause(device.id) : player.resume(device.id));

      if (turn.problem) {
        await changeGame((state) => setProblem(state, trackId, null));
      }
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, trackId, problem));
    }
  };

  const seekNow = async (deltaMs: number): Promise<void> => {
    const turn = playable((await game.get()).table);

    if (!turn) {
      return;
    }

    const { trackId } = turn.card;

    try {
      await player.seekBy(deltaMs, (await speaker()).id);
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, trackId, problem));
    }
  };

  return {
    seekTurn: (deltaMs: number) => serial(() => seekNow(deltaMs)),
    playTurn: () => serial(() => playNow()),
    replaySong: () => serial(() => playNow(true)),
    levelTurn: () => serial(levelNow),
    revealTurn: () => serial(revealNow),
    pauseTurn: () => serial(setSpeakerPaused(true)),
    resumeTurn: () => serial(setSpeakerPaused(false)),
  };
};
