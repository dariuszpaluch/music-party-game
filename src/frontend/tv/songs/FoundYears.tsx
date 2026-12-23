import type { ReactNode } from 'react';

import type { SongRow } from '../../../shared/songs';
import type { Dictionary } from '../../shared/i18n';
import { useTvText } from '../tvLang';
import styles from './FoundYears.module.css';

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
