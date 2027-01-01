import type { ReactNode } from 'react';

import { useHostControls } from '../../hostControls/hostControls';
import type { Missing } from '../../hostControls/start/startMissing';
import { startProblemOf } from '../../hostControls/start/startProblem';
import { useHostActions } from '../../hostControls/useHostActions';
import { Button } from '../../ui/Button';
import { usePhoneHost } from './phoneHost';
import styles from './PhoneHostSheet.module.css';

/** "Start gry" at the lower edge of the Host sheet. While an Intro runs, it opens the closed Intro window again. */
export const SheetStart = ({ missing, introId }: { missing: Missing[]; introId: string | null }): ReactNode => {
  const { t } = useHostControls();
  const { openSheet } = usePhoneHost();
  const { actions, sending, problem: refusal } = useHostActions();
  const problem = startProblemOf(refusal);

  return (
    <div className={styles.start}>
      {problem && (
        <p className={styles.problem} role="alert" data-testid="start-problem">
          {t.gameErrors[problem]}
        </p>
      )}
      {missing.length > 0 && (
        <p className={styles.missing} role="status" data-testid="start-missing">
          {t.startMissing(missing.map((item) => t.missing[item]).join(', '))}
        </p>
      )}
      <Button
        variant="primary"
        size="lg"
        icon="play"
        full
        data-testid="start-game"
        disabled={sending || (introId === null && missing.length > 0)}
        onClick={introId === null ? () => void actions.startIntro() : openSheet}
      >
        {sending ? t.starting : t.startGame}
      </Button>
    </div>
  );
};
