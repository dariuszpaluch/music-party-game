import type { ReactNode } from 'react';

import { DICTIONARY } from '../shared/i18n';
import { Button } from '../ui/Button';
import styles from './SettingsPanel.module.css';
import { useYears } from './useYears';
import { YearsBar } from './YearsBar';

const t = DICTIONARY.pl;

/**
 * The original-year part of the settings (canvas `Host-Settings`): the MusicBrainz check with its progress, and the
 * way to the unsure years, which the song list shows on its "Niepewne" tab.
 * @param props - `onShowUnsure` opens the song list on that tab.
 * @returns the section.
 */
export const YearsPanel = ({ onShowUnsure }: { onShowUnsure: () => void }): ReactNode => {
  const { status, failed, start } = useYears();
  if (!status) return failed ? <p className={styles.problem}>{t.yearsFailed}</p> : null;
  const { job } = status;
  return (
    <section className={styles.years} data-testid="years">
      <p className={styles.summary}>{t.yearsHint}</p>
      <Button
        variant="gold"
        icon="refresh-cw"
        loading={job.running}
        data-testid="years-check"
        disabled={job.running}
        onClick={() => void start()}
      >
        {job.running ? t.yearsChecking : t.yearsCheck}
      </Button>
      <div className={styles.progress}>
        <div className={styles.progressText}>
          <span data-testid="years-progress">{t.yearsProgress(job.done, job.total)}</span>
          <strong data-testid="years-percent">{job.total ? Math.round((job.done / job.total) * 100) : 0}%</strong>
        </div>
        <YearsBar done={job.done} total={job.total} />
      </div>
      {job.stopped && !job.running && (
        <p className={styles.problem} role="alert" data-testid="years-stopped">
          {t.yearsStopped}
        </p>
      )}
      {failed && (
        <p className={styles.problem} role="alert">
          {t.yearsFailed}
        </p>
      )}
      <div className={styles.unsureRow}>
        <h3 className={styles.legendInline} data-testid="years-unsure">
          {t.yearsUnsureHeading(job.unsure, job.done)}
        </h3>
        <Button variant="tonal" iconRight="chevron-right" data-testid="years-show-unsure" onClick={onShowUnsure}>
          {t.yearsShowUnsure}
        </Button>
      </div>
    </section>
  );
};
