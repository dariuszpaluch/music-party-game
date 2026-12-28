import type { AiAnswer, YearProvider, YearsCurrent } from '../../shared/years';
import type { CheckedYear } from '../collections/confirmedYear';
import { hasFinishedResult, hasOnlyAiAnswer } from '../collections/songYear';
import type { YearCheckSong } from './yearCheckSongs';

/**
 * A song of a run with the answers so far. `undefined`: no answer yet. `failed`: the question about this song failed.
 * `year`: the Collection year that the answers are compared with. `hasFinishedResult`: the file has
 * one, and only a new one may replace it. `savedAi`: the AI answer that the file has next to `pending`.
 * `isBeingWritten`: the song is settled, and later answers do not count.
 */
export type SongInRun = YearsCurrent & {
  year: number;
  isChosen: boolean;
  musicBrainz: number | 'no-match' | undefined;
  ai: AiAnswer | 'failed' | undefined;
  hasFinishedResult: boolean;
  savedAi: AiAnswer | undefined;
  isBeingWritten: boolean;
};

type AskedSong = Pick<YearCheckSong, 'title' | 'artist' | 'year'>;

export const isSameSong = (song: AskedSong, other: AskedSong): boolean =>
  song.title === other.title && song.artist === other.artist && song.year === other.year;

const knownMusicBrainz = ({ waitsFor, proposedMusicBrainz }: YearCheckSong): SongInRun['musicBrainz'] => {
  const hasResult = (waitsFor === 'ai' || waitsFor === 'saved-answer') && proposedMusicBrainz !== 'pending';

  return hasResult ? (proposedMusicBrainz ?? 'no-match') : undefined;
};

const knownAi = ({ waitsFor, proposedAi }: YearCheckSong): SongInRun['ai'] =>
  waitsFor === 'musicBrainz' || waitsFor === 'saved-answer' ? proposedAi : undefined;

/** Adds the answers that need no new request. A chosen song gets none: the host asked for new answers. */
export const withKnownAnswers = (song: SongInRun, file: YearCheckSong): SongInRun => {
  const { title, artist, year } = file;
  const current = {
    ...song,
    title,
    artist,
    year,
    hasFinishedResult: hasFinishedResult(file),
    savedAi: hasOnlyAiAnswer(file) ? file.proposedAi : undefined,
  };

  if (song.isChosen) {
    return current;
  }

  return {
    ...current,
    musicBrainz: song.musicBrainz ?? knownMusicBrainz(file),
    ai: song.ai ?? knownAi(file),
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
  hasFinishedResult: false,
  savedAi: undefined,
  isBeingWritten: false,
});

/** The song with its saved AI answer when AI gave no new one and cannot give one any more. */
export const withSavedAi = (song: SongInRun, canAiAnswer: boolean): SongInRun => {
  const hasNoNewAnswer = song.ai === 'failed' || (song.ai === undefined && !canAiAnswer);

  return hasNoNewAnswer ? { ...song, ai: song.savedAi ?? song.ai } : song;
};

/** `give-up`: the file keeps what it has, so the song still waits for a check. */
export type SongOutcome = 'wait' | 'write' | 'give-up';

/**
 * `canAnswer`: the providers that can still answer about the song in this run. `hasAi`: false when AI is not set up or
 * its limit is 0, so MusicBrainz decides alone.
 */
export const findOutcome = (
  { year, musicBrainz, ai, hasFinishedResult }: SongInRun,
  { canAnswer, hasAi }: { canAnswer: Record<YearProvider, boolean>; hasAi: boolean },
): SongOutcome => {
  if (musicBrainz === year || ai === year) {
    return 'write';
  }

  if ((musicBrainz === undefined && canAnswer.musicBrainz) || (ai === undefined && canAnswer.ai)) {
    return 'wait';
  }

  const shouldKeepFinishedResult = hasFinishedResult && hasAi && ai === undefined;

  return musicBrainz === undefined || ai === 'failed' || shouldKeepFinishedResult ? 'give-up' : 'write';
};

/**
 * The AI answer to write before MusicBrainz answers. Undefined: there is none, or a full result can be written.
 * `writeCheckedYear` does not write it over a finished result.
 */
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
