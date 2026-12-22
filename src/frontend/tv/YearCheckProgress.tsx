import type { ReactNode } from 'react';

import type { YearCheckStatus } from '../../shared/years';
import { Button } from '../ui/Button';
import { Spinner } from '../ui/Spinner';
import { useTvText } from './tvLang';
import styles from './YearCheckProgress.module.css';
import { YearsBar } from './YearsBar';

export const YearCheckProgress = ({ run, onStop }: { run: YearCheckStatus['run']; onStop: () => void }): ReactNode => {
  const t = useTvText();

  return (
    <output className={styles.pill} data-testid="year-check-progress">
      <Spinner size={16} />
      {t.yearCheckProgress(run.done, run.left)}
      <span className={styles.bar}>
        <YearsBar done={run.done} total={run.done + run.left} />
      </span>
      <Button
        variant="ghost"
        size="sm"
        shape="pill"
        icon="square"
        aria-label={t.yearsStop}
        data-testid="years-stop"
        onClick={onStop}
      />
    </output>
  );
};
