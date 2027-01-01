import type { ReactNode } from 'react';

import type { GameSettings } from '../../../shared/game';
import { useHostControls } from '../../hostControls/hostControls';
import { AnswerModeSwitch } from '../../hostControls/settings/AnswerModeSwitch';
import styles from '../../hostControls/settings/Settings.module.css';
import { SettingsFooter } from '../../hostControls/settings/SettingsFooter';
import { SongStartField } from '../../hostControls/settings/SongStartField';
import { TimeFields } from '../../hostControls/settings/TimeFields';
import { useHostActions } from '../../hostControls/useHostActions';
import { Modal } from '../../ui/Modal';
import { PhoneEndGameButton } from './PhoneEndGameButton';

/** The Settings window of the Phone host: only the settings that the Phone host can change. In a game it also has End game. */
export const PhoneSettingsDialog = ({
  settings,
  onClose,
}: {
  settings: GameSettings;
  onClose: () => void;
}): ReactNode => {
  const { t, game } = useHostControls();
  const hostActions = useHostActions();
  const { actions, problem } = hostActions;

  return (
    <Modal
      title={t.settings}
      onClose={onClose}
      testId="game-settings"
      className={styles.gameDialog}
      footer={
        <SettingsFooter problem={problem} closeLabel={t.gameSettingsClose} onClose={onClose}>
          {game && <PhoneEndGameButton from="game" hostActions={hostActions} />}
        </SettingsFooter>
      }
    >
      <div className={styles.columns}>
        <div className={styles.column}>
          <SongStartField settings={settings} changeSettings={actions.changeSettings} />
          <AnswerModeSwitch settings={settings} changeSettings={actions.changeSettings} />
        </div>
        <TimeFields settings={settings} changeSettings={actions.changeSettings} />
      </div>
    </Modal>
  );
};
