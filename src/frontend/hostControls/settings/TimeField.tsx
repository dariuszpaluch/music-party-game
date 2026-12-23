import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { CLOCK_MAX_S, CLOCK_MIN_S, CLOCK_STEP_S, type ClockSetting } from '../../../shared/game';
import { Input } from '../../ui/Input';
import { useHostControls } from '../hostControls';
import type { Change } from './change';
import styles from './SettingsDialog.module.css';

const TYPE_DEBOUNCE_MS = 400;

const validTime = (seconds: number): boolean =>
  Number.isInteger(seconds) && seconds >= CLOCK_MIN_S && seconds <= CLOCK_MAX_S;

export const TimeField = ({
  clock,
  saved,
  change,
}: {
  clock: ClockSetting;
  saved: number;
  change: Change;
}): ReactNode => {
  const { t } = useHostControls();
  const [text, setText] = useState(String(saved));
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<number>(undefined);
  useEffect(() => setText(String(saved)), [saved]);
  const flush = useCallback((): void => {
    clearTimeout(timeout.current);

    if (pending.current === undefined) {
      return;
    }

    change({ name: 'settings', times: { [clock]: pending.current } });
    pending.current = undefined;
  }, [clock, change]);
  useEffect(() => flush, [flush]);
  const id = `time-${clock}`;
  const { label, hint } = t.times[clock];
  const valid = validTime(Number(text));

  return (
    <div className={styles.timeRow}>
      <label htmlFor={id} className={styles.timeLabel}>
        {label}
        <span className={styles.hint}>{hint}</span>
      </label>
      <span className={styles.timeValue}>
        <Input
          id={id}
          className={styles.timeInput}
          size="sm"
          tone="panel"
          type="number"
          min={CLOCK_MIN_S}
          max={CLOCK_MAX_S}
          step={CLOCK_STEP_S}
          value={text}
          warn={!valid}
          data-testid={id}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            clearTimeout(timeout.current);
            pending.current = validTime(Number(next)) && Number(next) !== saved ? Number(next) : undefined;

            if (pending.current !== undefined) {
              timeout.current = setTimeout(flush, TYPE_DEBOUNCE_MS);
            }
          }}
          onBlur={() => {
            flush();

            if (!valid) {
              setText(String(saved));
            }
          }}
        />
        {t.timesUnit}
      </span>
    </div>
  );
};
