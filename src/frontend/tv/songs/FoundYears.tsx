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
  // The file does not say who confirmed the year. Only without the same AI year it was MusicBrainz for sure.
  const isConfirmedByMusicBrainz = song.source === 'auto-confirmed' && song.proposedAi !== song.year;
  const proposedYear = song.proposedMusicBrainz === 'pending' ? undefined : song.proposedMusicBrainz;
  const musicBrainzYear = isConfirmedByMusicBrainz ? song.year : proposedYear;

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
