import type { SongSources } from '../../shared/collections';
import type { GameDocument } from '../game/gameStore';
import { refuse } from '../game/refusal';
import type { Speaker } from './speaker';

type ReadGame = Pick<GameDocument, 'get'>;

/** For the music that must not take the speaker from the song of a Turn. A paused game runs too. */
export const refuseWhileGameRuns = async (game: ReadGame): Promise<void> => {
  if ((await game.get()).phase === 'playing') {
    refuse('already-started');
  }
};

/** Refused while a game runs, also when the host starts it while the song waits for the speaker. */
export const playOutsideGame = async (
  { game, speaker }: { game: ReadGame; speaker: Pick<Speaker, 'playOverBackground'> },
  findSources: () => Promise<SongSources>,
): Promise<void> => {
  await refuseWhileGameRuns(game);
  await speaker.playOverBackground(findSources, () => refuseWhileGameRuns(game));
};
