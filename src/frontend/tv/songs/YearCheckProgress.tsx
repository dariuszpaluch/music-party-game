import type { ReactNode } from 'react';

import type { YearCheckStatus } from '../../../shared/years';
import { Button } from '../../ui/Button';
import { Spinner } from '../../ui/Spinner';
import { useTvText } from '../tvLang';
import { YearsBar } from '../YearsBar';
import styles from './YearCheckProgress.module.css';

export const YearCheckProgress = ({ job, onStop }: { job: YearCheckStatus; onStop: () => void }): ReactNode => {
  const t = useTvText();
  const { provider, isRetrying, run } = job;

  return (
    <output className={styles.pill} data-testid="year-check-progress">
      <Spinner size={16} />
      {isRetrying ? t.yearCheckRetrying(run.done, run.left) : t.yearCheckProgress(provider, run.done, run.left)}
      <span className={styles.bar}>
        <YearsBar done={run.done} total={run.done + run.left} />
      </span>
      <Button variant="ghost" size="sm" shape="pill" icon="square" data-testid="years-stop" onClick={onStop}>
        {t.yearsStop}
      </Button>
    </output>
  );
};
