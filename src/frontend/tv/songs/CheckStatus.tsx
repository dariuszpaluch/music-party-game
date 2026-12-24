import type { ReactNode } from 'react';

import { Icon } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { useTvText } from '../tvLang';
import type { CheckState } from './CheckCell';
import styles from './CheckStatus.module.css';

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
