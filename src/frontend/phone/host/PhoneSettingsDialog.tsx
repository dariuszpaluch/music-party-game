import type { ReactNode } from 'react';

import type { GameSettings } from '../../../shared/game';
import { useHostControls } from '../../hostControls/hostControls';
import { AnswerModeSwitch } from '../../hostControls/settings/AnswerModeSwitch';
import styles from '../../hostControls/settings/Settings.module.css';
import { SettingsFooter } from '../../hostControls/settings/SettingsFooter';
import { SongStartField } from '../../hostControls/settings/SongStartField';
import { TimeFields } from '../../hostControls/settings/TimeFields';
import { useSettingsChange } from '../../hostControls/settings/useSettingsChange';
import { Modal } from '../../ui/Modal';

/** The Settings window of the Phone host: only the settings that the Phone host can change. */
export const PhoneSettingsDialog = ({
  settings,
  onClose,
}: {
  settings: GameSettings;
  onClose: () => void;
}): ReactNode => {
  const { t } = useHostControls();
  const { changeProblem, change } = useSettingsChange();

  return (
    <Modal title={t.settings} onClose={onClose} testId="game-settings" className={styles.gameDialog}>
      <div className={styles.columns}>
        <div className={styles.column}>
          <SongStartField settings={settings} change={change} />
          <AnswerModeSwitch settings={settings} change={change} />
        </div>
        <TimeFields settings={settings} change={change} />
      </div>
      <SettingsFooter problem={changeProblem} closeLabel={t.gameSettingsClose} onClose={onClose} />
    </Modal>
  );
};
