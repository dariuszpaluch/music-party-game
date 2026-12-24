import { useEffect, useRef, type ReactNode } from 'react';

import { Checkbox } from '../../ui/Checkbox';
import { useTvText } from '../tvLang';
import type { SelectedPart } from './selectionOf';
import styles from './SongListHead.module.css';
import rowStyles from './SongListRow.module.css';

type SongListHeadProps = {
  selectedPart: SelectedPart;
  hasCollectionColumn: boolean;
  /** Leave it out when the list has no songs. */
  onToggleAll?: () => void;
};

export const SongListHead = ({ selectedPart, hasCollectionColumn, onToggleAll }: SongListHeadProps): ReactNode => {
  const t = useTvText();
  const allRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (allRef.current) {
      allRef.current.indeterminate = selectedPart === 'some';
    }
  });

  return (
    <div className={`${styles.head} ${hasCollectionColumn ? rowStyles.colsWithCollection : rowStyles.cols}`}>
      <Checkbox
        ref={allRef}
        checked={selectedPart === 'all'}
        disabled={!onToggleAll}
        aria-label={t.songsSelectAll}
        data-testid="songs-select-all"
        onChange={onToggleAll}
      />
      <span aria-hidden="true">{t.songsColumns.on}</span>
      <span aria-hidden="true">{t.songsColumns.title}</span>
      <span aria-hidden="true">{t.songsColumns.artist}</span>
      <span aria-hidden="true">{t.songsColumns.year}</span>
      <span aria-hidden="true">{t.songsColumns.source}</span>
      {hasCollectionColumn && <span aria-hidden="true">{t.songsColumns.collection}</span>}
      <span aria-hidden="true" className={styles.lastHead}>
        {t.songsColumns.preview}
      </span>
    </div>
  );
};
