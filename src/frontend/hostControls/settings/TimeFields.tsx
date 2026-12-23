import type { ReactNode } from 'react';

import { CLOCK_SETTINGS, type GameSettings } from '../../../shared/game';
import { useHostControls } from '../hostControls';
import styles from './Settings.module.css';
import { TimeField } from './TimeField';
import type { Change } from './useSettingsChange';

export const TimeFields = ({ settings, change }: { settings: GameSettings; change: Change }): ReactNode => {
  const { t } = useHostControls();

  return (
    <fieldset className={styles.group} data-testid="times">
      <legend className={styles.legend}>{t.timesTitle}</legend>
      {CLOCK_SETTINGS.map((clock) => (
        <TimeField key={clock} clock={clock} saved={settings.times[clock]} change={change} />
      ))}
      <span className={styles.hint}>{t.timesNote}</span>
    </fieldset>
  );
};
