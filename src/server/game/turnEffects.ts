// Music around the turn rules: the song at the guess volume while guessing, full volume and the cover at the reveal.
// Every failure ends up in the state (the host sees it), never as an error answer: the game must go on.
import type { MusicProblem, SpeakerDevice } from '../../shared/music';
import { MusicError, type MusicPlayer } from '../music/musicPlayer';
import type { ChangeGame, GameDocument } from './gameStore';
import type { GameState } from './state';
import { setCover, setDuration, setProblem, skipUnavailable } from './turn';
import { keepDrawn } from './undo';

/** How many unplayable cards in a row are swapped before the host is asked to look. */
export const MAX_SKIPS = 5;
const MS_PER_S = 1_000;

type TurnEffectsOptions = {
  game: GameDocument;
  changeGame: ChangeGame;
  player: MusicPlayer;
  /** The picked speaker as Spotify lists it now. Throws `MusicError` when it cannot be used. */
  speaker: () => Promise<SpeakerDevice>;
  /** The host's volume setting: the reveal volume. */
  volume: () => Promise<number>;
  /** The host's volume while the players guess. */
  guessVolume: () => Promise<number>;
  /** Cover image URL of a track, or null. */
  cover: (trackId: string) => Promise<string | null>;
};

/**
 * The problem code of a failed music call. Anything that is not a `MusicError` is a bug or a network failure.
 * @param error - What was thrown.
 */
const problemOf = (error: unknown): MusicProblem => {
  if (error instanceof MusicError) return error.code;
  console.error('[music-party] music call failed:', error instanceof Error ? error.message : error);
  return 'failed';
};

/**
 * Creates the music effects of the turn.
 * @param options - Game, change function, player, speaker, volume and cover lookup.
 * @returns `playTurn` (after start, "Next" and the host's retry), `replayTurn` (after an undo: any step), `levelTurn` (an undo that keeps the song: the guess volume), `revealTurn` (after the reveal) and `pauseTurn` / `resumeTurn`.
 */
export const createTurnEffects = ({
  game,
  changeGame,
  player,
  speaker,
  volume,
  guessVolume,
  cover,
}: TurnEffectsOptions) => {
  // Every music effect runs after the one before it: a fast "Next" must not play the new song before the old reveal
  // has set its volume.
  let tail: Promise<unknown> = Promise.resolve();
  const serial = (effect: () => Promise<void>): Promise<void> => {
    const result = tail.then(effect);
    tail = result.catch(() => undefined);
    return result;
  };

  /** The turn of a table that may make sound: not paused (a pause must stay silent until "Wznów"). */
  const playable = (table: GameState['table']) => (table?.paused ? undefined : table?.turn);

  /**
   * Plays the song of the turn from the host's song start at the guess volume. An unplayable track is swapped for the next card.
   * With `anyStep` it also plays a turn that is past the guess (after an undo), at the volume of its step.
   */
  const playNow = async (anyStep = false): Promise<void> => {
    for (let attempt = 0; attempt <= MAX_SKIPS; attempt += 1) {
      const { table, settings } = await game.get();
      const turn = playable(table);
      if (!turn || (!anyStep && turn.step !== 'guessing')) return;
      const { trackId } = turn.card;
      try {
        const device = await speaker();
        // The host may have paused while the speaker was asked
        if (!playable((await game.get()).table)) return;
        // Volume first: Spotify does not keep the order of calls sent together
        if (device.supportsVolume) {
          await player.setVolume(await (turn.step === 'revealed' ? volume() : guessVolume()), device.id);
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
        // No card left to swap in: the problem is shown, the host decides
        if (after.table?.turn.card.trackId === trackId) return;
      }
    }
  };

  /** The reveal: the volume back to the host's setting (the song plays on) and the cover of the song. */
  const revealNow = async (): Promise<void> => {
    const turn = (await game.get()).table?.turn;
    if (!turn || turn.step !== 'revealed') return;
    const { trackId } = turn.card;
    try {
      const device = await speaker();
      // The host may have pressed "Next" while the speaker was asked: the volume belongs to the old song
      const now = playable((await game.get()).table);
      if (now?.step !== 'revealed' || now.card.trackId !== trackId) return;
      if (device.supportsVolume) await player.setVolume(await volume(), device.id);
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, trackId, problem));
    }
    const url = await cover(trackId);
    if (url) await changeGame((state) => setCover(state, trackId, url));
  };

  /** The song plays on, but its step needs another volume (after an undo of the reveal): the guess volume. */
  const levelNow = async (): Promise<void> => {
    const turn = playable((await game.get()).table);
    if (!turn || turn.step === 'revealed') return;
    const { trackId } = turn.card;
    try {
      const device = await speaker();
      if (device.supportsVolume) await player.setVolume(await guessVolume(), device.id);
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, trackId, problem));
    }
  };

  /** Pauses or resumes the speaker. A failure shows as the problem of the turn; the pause itself stays set. */
  const setSpeakerPaused = (paused: boolean) => async (): Promise<void> => {
    const turn = (await game.get()).table?.turn;
    if (!turn) return;
    const { trackId } = turn.card;
    try {
      const device = await speaker();
      await (paused ? player.pause(device.id) : player.resume(device.id));
      if (turn.problem) await changeGame((state) => setProblem(state, trackId, null));
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, trackId, problem));
    }
  };

  /** "+15 s": the song of the turn jumps forward. A failure shows as the problem of the turn. */
  const seekNow = async (deltaMs: number): Promise<void> => {
    const turn = playable((await game.get()).table);
    if (!turn) return;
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
    replayTurn: () => serial(() => playNow(true)),
    levelTurn: () => serial(levelNow),
    revealTurn: () => serial(revealNow),
    pauseTurn: () => serial(setSpeakerPaused(true)),
    resumeTurn: () => serial(setSpeakerPaused(false)),
  };
};
