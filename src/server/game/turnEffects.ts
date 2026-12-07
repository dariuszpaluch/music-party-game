// Music around the turn rules: the song at half the volume while guessing, full volume and the cover at the reveal.
// Every failure ends up in the state (the host sees it), never as an error answer: the game must go on.
import type { MusicProblem, SpeakerDevice } from '../../shared/music';
import { MusicError, type MusicPlayer } from '../music/musicPlayer';
import type { ChangeGame, GameDocument } from './gameStore';
import { setCover, setProblem, skipUnavailable } from './turn';

/** How many unplayable cards in a row are swapped before the host is asked to look. */
export const MAX_SKIPS = 5;

type TurnEffectsOptions = {
  game: GameDocument;
  changeGame: ChangeGame;
  player: MusicPlayer;
  /** The picked speaker as Spotify lists it now. Throws `MusicError` when it cannot be used. */
  speaker: () => Promise<SpeakerDevice>;
  /** The host's volume setting: the reveal volume. Guessing uses half of it. */
  volume: () => Promise<number>;
  /** Cover image URL of a track, or null. */
  cover: (trackId: string) => Promise<string | null>;
};

/**
 * Volume while the players guess: half of the host's setting, so people can talk.
 * @param volume - The host's volume setting.
 */
export const guessingVolume = (volume: number): number => Math.round(volume / 2);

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
 * @returns `playTurn` (after start, "Next" and the host's retry) and `revealTurn` (after the reveal).
 */
export const createTurnEffects = ({ game, changeGame, player, speaker, volume, cover }: TurnEffectsOptions) => {
  /** Plays the song of the turn from the start at half the volume. An unplayable track is swapped for the next card. */
  const playTurn = async (): Promise<void> => {
    for (let attempt = 0; attempt <= MAX_SKIPS; attempt += 1) {
      const turn = (await game.get()).table?.turn;
      if (!turn || turn.step !== 'guessing') return;
      const { trackId } = turn.card;
      try {
        const device = await speaker();
        // Volume first: Spotify does not keep the order of calls sent together
        if (device.supportsVolume) await player.setVolume(guessingVolume(await volume()), device.id);
        await player.play(`spotify:track:${trackId}`, device.id);
        if (turn.problem) await changeGame((state) => setProblem(state, trackId, null));
        return;
      } catch (error) {
        const problem = problemOf(error);
        if (problem !== 'track-unavailable' || attempt === MAX_SKIPS) {
          await changeGame((state) => setProblem(state, trackId, problem));
          return;
        }
        const after = await changeGame((state) => skipUnavailable(state, trackId));
        // No card left to swap in: the problem is shown, the host decides
        if (after.table?.turn.card.trackId === trackId) return;
      }
    }
  };

  /** The reveal: the volume back to the host's setting (the song plays on) and the cover of the song. */
  const revealTurn = async (): Promise<void> => {
    const turn = (await game.get()).table?.turn;
    if (!turn || turn.step !== 'revealed') return;
    const { trackId } = turn.card;
    try {
      const device = await speaker();
      if (device.supportsVolume) await player.setVolume(await volume(), device.id);
    } catch (error) {
      const problem = problemOf(error);
      await changeGame((state) => setProblem(state, trackId, problem));
    }
    const url = await cover(trackId);
    if (url) await changeGame((state) => setCover(state, trackId, url));
  };

  return { playTurn, revealTurn };
};
