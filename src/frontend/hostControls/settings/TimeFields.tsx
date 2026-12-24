import type { ReactNode } from 'react';

import { CLOCK_SETTINGS, type GameSettings } from '../../../shared/game';
import { useHostControls } from '../hostControls';
import type { HostActions } from '../useHostActions';
import styles from './Settings.module.css';
import { TimeField } from './TimeField';

export const TimeFields = ({
  settings,
  changeSettings,
}: {
  settings: GameSettings;
  changeSettings: HostActions<'phoneHost'>['changeSettings'];
}): ReactNode => {
  const { t } = useHostControls();

  return (
    <fieldset className={styles.group} data-testid="times">
      <legend className={styles.legend}>{t.timesTitle}</legend>
      {CLOCK_SETTINGS.map((clock) => (
        <TimeField key={clock} clock={clock} saved={settings.times[clock]} changeSettings={changeSettings} />
      ))}
      <span className={styles.hint}>{t.timesNote}</span>
    </fieldset>
  );
};
