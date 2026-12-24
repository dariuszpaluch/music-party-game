import type { ReactNode } from 'react';

import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { useTvText } from '../tvLang';
import type { SongListRowProps } from './SongListRow';
import styles from './SongListRow.module.css';

export const SourceCell = ({ song, check }: Pick<SongListRowProps, 'song' | 'check'>): ReactNode => {
  const t = useTvText();

  if (check === 'checking') {
    return (
      <span className={styles.working} data-testid="song-source">
        <Spinner />
        {t.songsChecking}
      </span>
    );
  }

  if (check === 'queued') {
    return (
      <span className={styles.waiting} data-testid="song-source">
        <Icon name="clock" size={16} />
        {t.songsQueued}
      </span>
    );
  }

  if (song.unsure) {
    return (
      <Chip tone="yellow" size="sm" icon="triangle-alert" data-testid="song-source">
        {t.songEdit.status.unsure}
      </Chip>
    );
  }

  return (
    <span className={styles[`source-${song.source}`]} data-testid="song-source">
      {(song.source === 'confirmed' || song.source === 'auto-confirmed') && (
        <Icon name="check" size={16} strokeWidth={2.6} />
      )}
      {t.songsSources[song.source]}
    </span>
  );
};
