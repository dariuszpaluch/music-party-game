import type { ReactNode } from 'react';

import { Button } from '../ui/Button';
import styles from './SelectedSongsBar.module.css';
import { useTvText } from './tvLang';

type SelectedSongsBarProps = {
  /** The number of selected songs. */
  count: number;
  onSwitch: (switchedOn: boolean) => void;
  onCheck: () => void;
  onUnselect: () => void;
};

export const SelectedSongsBar = ({ count, onSwitch, onCheck, onUnselect }: SelectedSongsBarProps): ReactNode => {
  const t = useTvText();

  return (
    <div className={styles.selection} role="toolbar" aria-label={t.songsSelection} data-testid="songs-selection">
      <b className={styles.selected} data-testid="songs-selected">
        {t.songsSelected(count)}
      </b>
      <span className={styles.spacer} />
      <Button size="sm" icon="ban" data-testid="songs-switch-off" onClick={() => onSwitch(false)}>
        {t.songsSwitchOff}
      </Button>
      <Button size="sm" icon="check" data-testid="songs-switch-on" onClick={() => onSwitch(true)}>
        {t.songsSwitchOn}
      </Button>
      <Button size="sm" icon="search" data-testid="songs-check-years" onClick={onCheck}>
        {t.songsCheckYears}
      </Button>
      <Button size="sm" variant="ghost" data-testid="songs-unselect" onClick={onUnselect}>
        {t.songsUnselect}
      </Button>
    </div>
  );
};
