import type { ReactNode } from 'react';

import type { SongRow } from '../../../shared/songs';
import type { YearChoiceSource } from '../../shared/i18n';
import { Button } from '../../ui/Button';
import { useTvText } from '../tvLang';
import styles from './YearChoices.module.css';

type ProposedYear = { year: number; sources: YearChoiceSource[] };

const proposedYearsOf = ({ proposedMusicBrainz, proposedAi }: SongRow): ProposedYear[] => {
  const musicBrainzYear = proposedMusicBrainz === 'pending' ? undefined : proposedMusicBrainz;
  const aiYear = proposedAi === 'unknown' ? undefined : proposedAi;

  if (musicBrainzYear !== undefined && musicBrainzYear === aiYear) {
    return [{ year: aiYear, sources: ['musicBrainz', 'ai'] }];
  }

  return [
    ...(musicBrainzYear === undefined ? [] : [{ year: musicBrainzYear, sources: ['musicBrainz' as const] }]),
    ...(aiYear === undefined ? [] : [{ year: aiYear, sources: ['ai' as const] }]),
  ];
};

type YearChoicesProps = {
  song: SongRow;
  /** Marks the button of this year as pressed. `null`: no year is chosen. Without it, a click is the final choice. */
  chosenYear?: number | null;
  onChoose: (year: number) => void;
  /** The year buttons do nothing, but keep the keyboard focus. */
  disabled?: boolean;
  /** More buttons, after the years. */
  children?: ReactNode;
};

/** The Collection year and the Proposed years of a song with an Unsure year: one button for each different year. */
export const YearChoices = ({
  song,
  chosenYear,
  onChoose,
  disabled = false,
  children,
}: YearChoicesProps): ReactNode => {
  const t = useTvText();
  const proposedYears = proposedYearsOf(song);
  const { collectionYear = song.year } = song;
  const sameAsCollection = proposedYears.find(({ year }) => year === collectionYear);
  const otherYears = proposedYears.filter((proposed) => proposed !== sameAsCollection);
  const look = (year: number) =>
    chosenYear === undefined
      ? {}
      : { pressed: chosenYear === year, variant: chosenYear === year ? ('gold' as const) : ('secondary' as const) };

  const choose = (year: number): void => {
    if (!disabled) {
      onChoose(year);
    }
  };

  return (
    <div
      className={styles.choices}
      role="group"
      aria-label={t.songsYearChoice(song.title)}
      data-testid="song-year-choice"
    >
      <Button
        size="sm"
        {...look(collectionYear)}
        aria-disabled={disabled || undefined}
        data-testid="song-keep-year"
        onClick={() => choose(collectionYear)}
      >
        {t.songsKeepYear(collectionYear, ['csv', ...(sameAsCollection?.sources ?? [])])}
      </Button>
      {otherYears.map(({ year, sources }) => (
        <Button
          key={year}
          size="sm"
          {...look(year)}
          aria-disabled={disabled || undefined}
          data-testid="song-use-year"
          onClick={() => choose(year)}
        >
          {t.songsUseYear(year, sources)}
        </Button>
      ))}
      {children}
      {song.proposedMusicBrainz === undefined && <span className={styles.noYear}>{t.songsNoMusicBrainzYear}</span>}
      {song.proposedMusicBrainz === 'pending' && <span className={styles.noYear}>{t.songsMusicBrainzWaiting}</span>}
      {song.proposedAi === 'unknown' && <span className={styles.noYear}>{t.songsNoAiYear}</span>}
    </div>
  );
};
