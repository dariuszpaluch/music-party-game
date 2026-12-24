import type { ReactNode } from 'react';

import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { useTvText } from '../tvLang';
import { CheckStatus } from './CheckStatus';
import type { SongListRowProps } from './SongListRow';
import styles from './SongListRow.module.css';

export const SourceCell = ({ song, check }: Pick<SongListRowProps, 'song' | 'check'>): ReactNode => {
  const t = useTvText();

  if (check !== 'idle') {
    return (
      <span data-testid="song-source">
        <CheckStatus check={check} />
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
