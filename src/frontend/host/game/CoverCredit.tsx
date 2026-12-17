import type { ReactNode } from 'react';

import { DICTIONARY } from '../../shared/i18n';
import styles from './CoverCredit.module.css';

/** Spotify's terms ask for an attribution with a link back wherever a cover from Spotify is shown. */
export const CoverCredit = ({ trackId }: { trackId: string | null }): ReactNode =>
  trackId ? (
    <a
      className={styles.credit}
      data-testid="cover-credit"
      href={`https://open.spotify.com/track/${trackId}`}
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
