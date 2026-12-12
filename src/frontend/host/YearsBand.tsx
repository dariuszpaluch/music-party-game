import type { ReactNode } from 'react';

import type { YearsJobStatus } from '../../shared/years';
import { DICTIONARY } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import styles from './YearsBand.module.css';
import { YearsBar } from './YearsBar';

const t = DICTIONARY.pl;

/**
 * The "Lata z MusicBrainz" band of the song list (canvas `Host-Songs-Years`): progress, the song in progress with
 * "Zatrzymaj", or "Sprawdź niesprawdzone"; a check that stopped on an error says so. The numbers are the ones of the
 * settings (every song without a printed year).
 * @param props - The job status and its two actions.
 * @returns the band.
 */
export const YearsBand = ({
  job,
  onCheckAll,
  onStop,
}: {
  job: YearsJobStatus;
  onCheckAll: () => void;
  onStop: () => void;
}): ReactNode => (
  <section className={styles.band} aria-label={t.yearsBand} data-testid="years-band">
    <h3 className={styles.title}>
      <Icon name="search" size={20} strokeWidth={2.2} />
      {t.yearsBand}
    </h3>
    <div className={styles.progress}>
      <YearsBar done={job.done} total={job.total} />
      <span className={styles.summary} data-testid="years-progress">
        {t.yearsBandSummary(job.done, job.total, job.unsure)}
      </span>
    </div>
    {job.running ? (
      <div className={styles.actions}>
        <output className={styles.running} data-testid="years-running">
          <Spinner size={18} />
          <span className={styles.name}>
            {job.current ? t.yearsRunning(`${job.current.title} - ${job.current.artist}`) : t.songsChecking}
          </span>
        </output>
        <Button variant="tonal" icon="square" data-testid="years-stop" onClick={onStop}>
          {t.yearsStop}
        </Button>
      </div>
    ) : (
      <Button variant="primary" data-testid="years-check-all" onClick={onCheckAll}>
        {t.yearsCheckAll}
      </Button>
    )}
    {job.stopped && !job.running && (
      <p className={styles.problem} role="alert" data-testid="years-stopped">
        {t.yearsStopped}
      </p>
    )}
  </section>
);
