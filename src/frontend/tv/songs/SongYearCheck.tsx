import type { ReactNode } from 'react';

import type { SongRow } from '../../../shared/songs';
import type { Dictionary } from '../../shared/i18n';
import { Button } from '../../ui/Button';
import { useTvText } from '../tvLang';
import styles from './SongYearCheck.module.css';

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

const checkLabel = (t: Dictionary, check: CheckState, song: SongRow): string => {
  if (check === 'queued') {
    return t.songsQueued;
  }

  return song.isChecked ? t.songsRecheck : t.songsCheck;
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

  return (
    <Button
      variant="tonal"
      full
      loading={check === 'checking'}
      disabled={check !== 'idle'}
      aria-label={song.isChecked ? t.songsRecheckAria(song.title) : t.songsCheckAria(song.title)}
      data-testid="song-check"
      onClick={() => onCheck(song)}
    >
      {checkLabel(t, check, song)}
    </Button>
  );
};
