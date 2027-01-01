import { useEffect, useState, type ChangeEvent, type FocusEvent, type ReactNode } from 'react';

import { CLOCK_MAX_S, CLOCK_MIN_S, CLOCK_STEP_S, type ClockSetting } from '../../../shared/game';
import { useDebounce } from '../../shared/useDebounce';
import { Input } from '../../ui/Input';
import { useHostControls } from '../hostControls';
import type { HostActions } from '../useHostActions';
import styles from './Settings.module.css';

const TYPE_DEBOUNCE_MS = 400;

const isValidTime = (seconds: number): boolean =>
  Number.isInteger(seconds) && seconds >= CLOCK_MIN_S && seconds <= CLOCK_MAX_S;

const isLeftForAnotherWindow = ({ currentTarget, relatedTarget }: FocusEvent): boolean =>
  relatedTarget !== null && !currentTarget.closest('dialog')?.contains(relatedTarget);

export const TimeField = ({
  clock,
  saved,
  changeSettings,
}: {
  clock: ClockSetting;
  saved: number;
  changeSettings: HostActions<'phoneHost'>['changeSettings'];
}): ReactNode => {
  const { t } = useHostControls();
  const [text, setText] = useState(String(saved));
  const { sendLater, sendNow, drop } = useDebounce(
    (seconds: number) => void changeSettings({ times: { [clock]: seconds } }),
    TYPE_DEBOUNCE_MS,
  );
  useEffect(() => setText(String(saved)), [saved]);
  const id = `time-${clock}`;
  const { label, hint } = t.times[clock];
  const isValid = isValidTime(Number(text));

  const typeTime = (event: ChangeEvent<HTMLInputElement>): void => {
    const next = Number(event.target.value);
    setText(event.target.value);

    if (isValidTime(next) && next !== saved) {
      sendLater(next);
    } else {
      drop();
    }
  };

  const leaveField = (event: FocusEvent): void => {
    sendNow();

    if (!isValid && !isLeftForAnotherWindow(event)) {
      setText(String(saved));
    }
  };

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
          warn={!isValid}
          data-testid={id}
          onChange={typeTime}
          onBlur={leaveField}
        />
        {t.timesUnit}
      </span>
    </div>
  );
};
