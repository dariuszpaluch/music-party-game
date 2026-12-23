import type { ReactNode } from 'react';

import type { SongRow } from '../../shared/songs';
import type { Dictionary } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import styles from './SongYearCheck.module.css';
import { useTvText } from './tvLang';

export type CheckState = 'idle' | 'checking' | 'queued';

const aiStatus = (t: Dictionary, { proposedAi }: SongRow): string => {
  if (proposedAi === undefined) {
    return t.songsAiNotAsked;
  }

  return proposedAi === 'unknown' ? t.songsAiNone : `${t.yearProviderNames.ai} ${proposedAi}`;
};

/** The years that MusicBrainz and AI gave. Nothing when the file has none. */
export const FoundYears = ({ song }: { song: SongRow }): ReactNode => {
  const t = useTvText();
  // The file keeps no MusicBrainz year for an auto-confirmed song: it is the year of the song.
  const musicBrainzYear = song.source === 'auto-confirmed' ? song.year : song.proposedMusicBrainz;

  if (musicBrainzYear === undefined && song.proposedAi === undefined) {
    return null;
  }

  return (
    <span className={styles.foundYears} data-testid="song-found-years">
      {musicBrainzYear !== undefined && `${t.yearProviderNames.musicBrainz} ${musicBrainzYear} · `}
      {aiStatus(t, song)}
    </span>
  );
};

/** Nothing for a song that no check has to take. */
export const CheckStatus = ({ check }: { check: CheckState }): ReactNode => {
  const t = useTvText();

  if (check === 'idle') {
    return null;
  }

  return (
    <span className={styles[check]} data-testid="song-check-status">
      {check === 'checking' ? <Spinner /> : <Icon name="clock" size={16} />}
      {check === 'checking' ? t.songsChecking : t.songsQueued}
    </span>
  );
};

/** The button that checks the year. Nothing when the year is confirmed. */
export const CheckCell = ({
  song,
  check,
  onCheck,
}: {
  song: SongRow;
  check: CheckState;
  onCheck: (song: SongRow) => void;
}): ReactNode => {
  const t = useTvText();

  if (song.source === 'confirmed' || song.source === 'auto-confirmed') {
    return null;
  }

  const label = song.isChecked ? t.songsRecheckAria(song.title) : t.songsCheckAria(song.title);

  return (
    <Button
      variant="tonal"
      icon={song.isChecked ? 'rotate-ccw' : 'calendar-search'}
      loading={check === 'checking'}
      disabled={check !== 'idle'}
      aria-label={label}
      title={label}
      data-testid="song-check"
      onClick={() => onCheck(song)}
    />
  );
};
