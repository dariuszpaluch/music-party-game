import type { ReactNode } from 'react';

import { YEAR_PROVIDERS, type YearCheckStatus } from '../../../shared/years';
import { Button } from '../../ui/Button';
import { Spinner } from '../../ui/Spinner';
import { useTvText } from '../tvLang';
import { YearsBar } from '../YearsBar';
import styles from './YearCheckProgress.module.css';

export const YearCheckProgress = ({ job, onStop }: { job: YearCheckStatus; onStop: () => void }): ReactNode => {
  const t = useTvText();
  const { providers, run } = job;
  const activeProviders = YEAR_PROVIDERS.filter((provider) => providers[provider].state === 'asking');
  const isMusicBrainzBusy = providers.musicBrainz.state === 'retrying';

  return (
    <output className={styles.pill} data-testid="year-check-progress">
      <Spinner size={16} />
      {isMusicBrainzBusy
        ? t.yearCheckRetrying(activeProviders, run.done, run.left)
        : t.yearCheckProgress(activeProviders, run.done, run.left)}
      <span className={styles.bar}>
        <YearsBar done={run.done} total={run.done + run.left} />
      </span>
      <Button size="sm" shape="pill" data-testid="years-stop" onClick={onStop}>
        {t.yearsStop}
      </Button>
    </output>
  );
};
