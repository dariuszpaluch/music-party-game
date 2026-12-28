import type { AiAnswer, YearProvider, YearsCurrent } from '../../shared/years';
import type { CheckedYear } from '../collections/confirmedYear';
import type { YearCheckSong } from './yearCheckSongs';

/**
 * A song of a run with the answers so far. `undefined`: no answer yet. `failed`: the question about this song failed.
 * `year`: the Collection year that the answers are compared with. `isSavedForAi`: the file has the MusicBrainz result
 * already, only AI is missing. `isBeingWritten`: the song is settled, and later answers do not count.
 */
export type SongInRun = YearsCurrent & {
  year: number;
  isChosen: boolean;
  musicBrainz: number | 'no-match' | undefined;
  ai: AiAnswer | 'failed' | undefined;
  isSavedForAi: boolean;
  isBeingWritten: boolean;
};

type AskedSong = Pick<YearCheckSong, 'title' | 'artist' | 'year'>;

export const isSameSong = (song: AskedSong, other: AskedSong): boolean =>
  song.title === other.title && song.artist === other.artist && song.year === other.year;

const savedMusicBrainz = ({ waitsFor, proposedMusicBrainz }: YearCheckSong): SongInRun['musicBrainz'] => {
  const hasResult = (waitsFor === 'ai' || waitsFor === 'saved-answer') && proposedMusicBrainz !== 'pending';

  return hasResult ? (proposedMusicBrainz ?? 'no-match') : undefined;
};

const savedAi = ({ waitsFor, proposedAi }: YearCheckSong): SongInRun['ai'] =>
  waitsFor === 'musicBrainz' || waitsFor === 'saved-answer' ? proposedAi : undefined;

/** Adds the answers that need no new request. A chosen song gets none: the host asked for new answers. */
export const withKnownAnswers = (song: SongInRun, file: YearCheckSong): SongInRun => {
  const { title, artist, year, waitsFor } = file;
  const current = { ...song, title, artist, year };

  if (song.isChosen) {
    return current;
  }

  return {
    ...current,
    musicBrainz: song.musicBrainz ?? savedMusicBrainz(file),
    ai: song.ai ?? savedAi(file),
    isSavedForAi: waitsFor === 'ai',
  };
};

export const toSongInRun = (file: YearCheckSong, isChosen: boolean): SongInRun => ({
  spotifyId: file.spotifyId,
  title: file.title,
  artist: file.artist,
  year: file.year,
  isChosen,
  musicBrainz: undefined,
  ai: undefined,
  isSavedForAi: false,
  isBeingWritten: false,
});

/** `give-up`: the file keeps what it has, so the song still waits for a check. */
export type SongOutcome = 'wait' | 'write' | 'give-up';

/** `canAnswer`: the providers that can still answer about the song in this run. */
export const findOutcome = (
  { year, musicBrainz, ai, isSavedForAi }: SongInRun,
  canAnswer: Record<YearProvider, boolean>,
): SongOutcome => {
  if (musicBrainz === year || ai === year) {
    return 'write';
  }

  if ((musicBrainz === undefined && canAnswer.musicBrainz) || (ai === undefined && canAnswer.ai)) {
    return 'wait';
  }

  const hasNothingNew = isSavedForAi && ai === undefined;

  return musicBrainz === undefined || ai === 'failed' || hasNothingNew ? 'give-up' : 'write';
};

/** The AI answer to write before MusicBrainz answers. Undefined: there is none, or a full result can be written. */
export const toAiOnlyYear = ({ year, musicBrainz, ai }: SongInRun): CheckedYear | undefined =>
  musicBrainz !== undefined || ai === undefined || ai === 'failed' || ai === year
    ? undefined
    : { lookedUpYear: year, year, yearStatus: 'to-confirm', proposedMusicBrainz: 'pending', proposedAi: ai };

/** The result to write for a song with the outcome `write`. */
export const toCheckedYear = ({ year, musicBrainz, ai }: SongInRun): CheckedYear => {
  const originalYear = musicBrainz === 'no-match' ? undefined : musicBrainz;
  const proposedAi = ai === 'failed' ? undefined : ai;
  const isCollectionYearRight = originalYear === year || proposedAi === year;

  if (isCollectionYearRight || (originalYear !== undefined && originalYear === proposedAi)) {
    return {
      lookedUpYear: year,
      year: isCollectionYearRight ? year : originalYear!,
      yearStatus: 'auto-confirmed',
      proposedMusicBrainz: undefined,
      proposedAi,
    };
  }

  return { lookedUpYear: year, year, yearStatus: 'to-confirm', proposedMusicBrainz: originalYear, proposedAi };
};
