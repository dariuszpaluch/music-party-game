import type { ReactNode } from 'react';

import type { GameProblem } from '../../shared/i18n';
import { Button } from '../../ui/Button';
import { useHostControls } from '../hostControls';
import styles from './Settings.module.css';

/** `children`: the buttons before the close button. */
export const SettingsFooter = ({
  problem,
  closeLabel,
  onClose,
  children,
}: {
  problem: GameProblem | null;
  closeLabel: string;
  onClose: () => void;
  children?: ReactNode;
}): ReactNode => {
  const { t } = useHostControls();

  return (
    <>
      {problem && (
        <p className={styles.problem} role="alert" data-testid="game-settings-problem">
          {t.gameErrors[problem]}
        </p>
      )}
      <div className={styles.footer}>
        {children}
        <Button variant="primary" className={styles.close} data-testid="settings-close" onClick={onClose}>
          {closeLabel}
        </Button>
      </div>
    </>
  );
};
