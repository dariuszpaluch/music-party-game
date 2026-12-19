import type { ReactNode } from 'react';

import { DICTIONARY } from '../../shared/i18n';
import styles from './CoverCredit.module.css';

export const CoverCredit = ({ spotifyId }: { spotifyId: string | null }): ReactNode =>
  spotifyId ? (
    <a
      className={styles.credit}
      data-testid="cover-credit"
      href={`https://open.spotify.com/track/${spotifyId}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {DICTIONARY.pl.coverCredit}
    </a>
  ) : (
    <span className={styles.credit} data-testid="cover-credit">
      {DICTIONARY.pl.coverCredit}
    </span>
  );
