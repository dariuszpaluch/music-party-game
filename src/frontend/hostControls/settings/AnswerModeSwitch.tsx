import type { ReactNode } from 'react';

import { ANSWER_MODES, type GameSettings } from '../../../shared/game';
import { Segmented } from '../../ui/Segmented';
import { useHostControls } from '../hostControls';
import styles from './Settings.module.css';
import type { Change } from './useSettingsChange';

export const AnswerModeSwitch = ({ settings, change }: { settings: GameSettings; change: Change }): ReactNode => {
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
        onChange={(answerMode) => change({ name: 'settings', answerMode })}
      />
      <span className={styles.hint}>
        {t.answerModeHint(settings.times[settings.answerMode === 'voice' ? 'answerVoice' : 'answerType'])}
      </span>
    </fieldset>
  );
};
