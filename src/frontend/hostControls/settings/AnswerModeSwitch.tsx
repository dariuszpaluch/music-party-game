import type { ReactNode } from 'react';

import { ANSWER_MODES, type GameSettings } from '../../../shared/game';
import { Segmented } from '../../ui/Segmented';
import { useHostControls } from '../hostControls';
import type { HostActions } from '../useHostActions';
import styles from './Settings.module.css';

export const AnswerModeSwitch = ({
  settings,
  changeSettings,
}: {
  settings: GameSettings;
  changeSettings: HostActions<'phoneHost'>['changeSettings'];
}): ReactNode => {
  const { t } = useHostControls();

  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>{t.answerModeTitle}</legend>
      <Segmented
        aria-label={t.answerModeTitle}
        shape="rounded"
        size="lg"
        full
        track="raised"
        options={ANSWER_MODES.map((mode) => ({
          value: mode,
          label: t.answerModes[mode],
          icon: mode === 'type' ? 'keyboard' : 'mic',
        }))}
        value={settings.answerMode}
        onChange={(answerMode) => void changeSettings({ answerMode })}
      />
      <span className={styles.hint}>
        {t.answerModeHint(settings.times[settings.answerMode === 'voice' ? 'answerVoice' : 'answerType'])}
      </span>
    </fieldset>
  );
};
