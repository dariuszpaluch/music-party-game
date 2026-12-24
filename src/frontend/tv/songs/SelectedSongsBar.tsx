import type { ReactNode } from 'react';

import { Button } from '../../ui/Button';
import { useTvText } from '../tvLang';
import styles from './SelectedSongsBar.module.css';

type SelectedSongsBarProps = {
  count: number;
  onSwitchOff: () => void;
  onSwitchOn: () => void;
  onCheck: () => void;
  onUnselect: () => void;
};

export const SelectedSongsBar = ({
  count,
  onSwitchOff,
  onSwitchOn,
  onCheck,
  onUnselect,
}: SelectedSongsBarProps): ReactNode => {
  const t = useTvText();

  return (
    <div
      className={styles.selectedSongs}
      role="toolbar"
      aria-label={t.songsSelectedLabel}
      data-testid="selected-songs-bar"
    >
      <b className={styles.selected} data-testid="songs-selected">
        {t.songsSelected(count)}
      </b>
      <span className={styles.spacer} />
      <Button size="sm" icon="ban" data-testid="songs-switch-off" onClick={onSwitchOff}>
        {t.songsSwitchOff}
      </Button>
      <Button size="sm" icon="check" data-testid="songs-switch-on" onClick={onSwitchOn}>
        {t.songsSwitchOn}
      </Button>
      <Button size="sm" icon="calendar-search" data-testid="songs-check-years" onClick={onCheck}>
        {t.songsCheckYears}
      </Button>
      <Button size="sm" variant="ghost" data-testid="songs-unselect" onClick={onUnselect}>
        {t.songsUnselect}
      </Button>
    </div>
  );
};
