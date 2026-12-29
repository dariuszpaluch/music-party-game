import type { ReactNode } from 'react';

import { Button } from '../../ui/Button';
import { AiLimitQuestion } from '../AiLimitQuestion';
import styles from '../SettingsPanel.module.css';
import { useTvText } from '../tvLang';
import { useYears } from '../useYears';
import { YearsBar } from '../YearsBar';
import { YearProviders } from './YearProviders';

type YearsPanelProps = {
  onShowUnsure: () => void;
  /** A new value reads the numbers again. */
  refreshKey?: string | null;
};

export const YearsPanel = ({ onShowUnsure, refreshKey }: YearsPanelProps): ReactNode => {
  const t = useTvText();
  const { status, failed, start, askMoreAi } = useYears({ refreshKey });

  if (!status) {
    return failed ? <p className={styles.problem}>{t.yearsFailed}</p> : null;
  }

  const { job } = status;

  return (
    <section className={styles.years} data-testid="years">
      <YearProviders ai={status.ai} stopped={job.stopped} />
      <Button
        variant="gold"
        icon="rotate-ccw"
        loading={job.running}
        data-testid="year-check"
        disabled={job.running}
        onClick={() => void start()}
      >
        {job.running ? t.yearCheckRunning : t.yearCheck}
      </Button>
      <div className={styles.progress}>
        <div className={styles.progressText}>
          <span data-testid="years-progress">{t.yearsProgress(job.done, job.total)}</span>
          <strong data-testid="years-percent">{job.total ? Math.round((job.done / job.total) * 100) : 0}%</strong>
        </div>
        <YearsBar done={job.done} total={job.total} />
        <p className={styles.summary} data-testid="years-left">
          {t.yearsLeft(job.left)}
        </p>
      </div>
      {job.reachedAiLimit !== null && <AiLimitQuestion limit={job.reachedAiLimit} onAskMore={() => void askMoreAi()} />}
      {job.stopped && !job.running && !(job.reachedAiLimit !== null && job.stopped === 'ai-limit-reached') && (
        <p className={styles.problem} role="alert" data-testid="years-stopped">
          {t.yearsStopped[job.stopped]}
        </p>
      )}
      {failed && (
        <p className={styles.problem} role="alert">
          {t.yearsFailed}
        </p>
      )}
      <div className={styles.unsureRow}>
        <h3 className={styles.legendInline} data-testid="years-unsure">
          {t.yearsUnsureHeading(job.unsure, job.total)}
        </h3>
        <Button variant="tonal" iconRight="chevron-right" data-testid="years-show-unsure" onClick={onShowUnsure}>
          {t.yearsShowUnsure}
        </Button>
      </div>
    </section>
  );
};
