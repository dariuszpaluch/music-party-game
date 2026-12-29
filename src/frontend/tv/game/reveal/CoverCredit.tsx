import type { ReactNode } from 'react';

import { isFileCover } from '../../../../shared/covers';
import { useTvText } from '../../tvLang';
import styles from './CoverCredit.module.css';

/** Shows nothing for the cover of a Song file: it is not from Spotify. */
export const CoverCredit = ({ cover, spotifyId }: { cover: string; spotifyId: string | null }): ReactNode => {
  const t = useTvText();

  if (isFileCover(cover)) {
    return null;
  }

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
