import type { ReactNode } from 'react';

import { useHostControls } from '../../hostControls/hostControls';
import type { GameProblem } from '../../shared/i18n';
import styles from './PhoneHostSheet.module.css';

export const SheetProblem = ({ problem }: { problem: GameProblem | null }): ReactNode => {
  const { t } = useHostControls();

  return (
    problem && (
      <p className={styles.problem} role="alert" data-testid="host-sheet-problem">
        {t.gameErrors[problem]}
      </p>
    )
  );
};
