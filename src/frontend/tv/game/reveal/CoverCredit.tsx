import type { ReactNode } from 'react';

import { useTvText } from '../../tvLang';
import styles from './CoverCredit.module.css';

export const CoverCredit = ({ spotifyId }: { spotifyId: string | null }): ReactNode => {
  const t = useTvText();

  return spotifyId ? (
    <a
      className={styles.credit}
      data-testid="cover-credit"
      href={`https://open.spotify.com/track/${spotifyId}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {t.coverCredit}
    </a>
  ) : (
    <span className={styles.credit} data-testid="cover-credit">
      {t.coverCredit}
    </span>
  );
};
