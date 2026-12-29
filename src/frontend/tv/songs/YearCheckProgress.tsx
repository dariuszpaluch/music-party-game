import type { ReactNode } from 'react';

import { YEAR_PROVIDERS, type YearCheckStatus, type YearsStatus } from '../../../shared/years';
import { Button } from '../../ui/Button';
import { Spinner } from '../../ui/Spinner';
import { useTvText } from '../tvLang';
import { YearsBar } from '../YearsBar';
import styles from './YearCheckProgress.module.css';

/** Why AI asks nothing. Undefined: AI works, or it has nothing to ask now. */
const aiIdleReasonOf = (
  ai: YearsStatus['ai'],
  { providers, stopped, reachedAiLimit }: YearCheckStatus,
): 'off' | 'failed' | 'limit' | undefined => {
  if (ai !== 'on') {
    return 'off';
  }

  if (providers.ai.state !== 'idle') {
    return undefined;
  }

  if (stopped === 'ai-failed') {
    return 'failed';
  }

  return reachedAiLimit === null ? undefined : 'limit';
};

export const YearCheckProgress = ({
  status: { job, ai },
  onStop,
}: {
  status: YearsStatus;
  onStop: () => void;
}): ReactNode => {
  const t = useTvText();
  const { providers, run } = job;
  const activeProviders = YEAR_PROVIDERS.filter((provider) => providers[provider].state === 'asking');
  const aiIdleReason = aiIdleReasonOf(ai, job);
  const isMusicBrainzBusy = providers.musicBrainz.state === 'retrying';

  return (
    <output className={styles.pill} data-testid="year-check-progress">
      <Spinner size={16} />
      {isMusicBrainzBusy
        ? t.yearCheckRetrying(activeProviders, run.done, run.left)
        : t.yearCheckProgress(activeProviders, run.done, run.left)}
      {aiIdleReason && <span data-testid="year-check-ai-idle">{t.yearCheckAiIdle[aiIdleReason]}</span>}
      <span className={styles.bar}>
        <YearsBar done={run.done} total={run.done + run.left} />
      </span>
      <Button size="sm" shape="pill" data-testid="years-stop" onClick={onStop}>
        {t.yearsStop}
      </Button>
    </output>
  );
};
