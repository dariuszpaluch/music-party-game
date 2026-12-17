import { useEffect, useState, type ReactNode } from 'react';

import { DICTIONARY } from '../shared/i18n';
import styles from './DeckLoading.module.css';

const t = DICTIONARY.pl;
const POLL_MS = 500;

type Progress = { done: number; total: number };

/**
 * The loading screen between "Start gry" and the first turn, while the server gets the card data of a deck with only
 * Spotify links. Polls the progress; shows nothing for a deck that needs no loading (the server answers null).
 */
export const DeckLoading = (): ReactNode => {
  const [progress, setProgress] = useState<Progress | null>(null);
  useEffect(() => {
    const read = (): void =>
      void fetch('/api/host/game/loading')
        .then(async (res) => (res.ok ? ((await res.json()) as { progress: Progress | null }).progress : null))
        .then(setProgress)
        .catch(() => undefined);
    read();
    const timer = setInterval(read, POLL_MS);

    return () => clearInterval(timer);
  }, []);

  if (!progress) {
    return null;
  }

  return (
    <div className={styles.loading} role="status" data-testid="deck-loading">
      <p className={styles.title}>{t.deckLoading}</p>
      <progress className={styles.bar} max={progress.total} value={progress.done} />
      <p className={styles.count} data-testid="deck-loading-count">
        {t.deckLoadingCount(progress.done, progress.total)}
      </p>
    </div>
  );
};
