import type { ReactNode } from 'react';

import { DICTIONARY } from '../../shared/i18n';
import styles from './CoverCredit.module.css';

/** Spotify's terms ask for an attribution wherever a cover from Spotify is shown. */
export const CoverCredit = (): ReactNode => (
  <span className={styles.credit} data-testid="cover-credit">
    {DICTIONARY.pl.coverCredit}
  </span>
);
