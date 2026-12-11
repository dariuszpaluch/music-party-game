import type { ReactNode } from 'react';

import styles from './Forms.module.css';

export type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Text next to the switch when on, e.g. "Tak". */
  onLabel?: string;
  /** Text next to the switch when off, e.g. "Nie". */
  offLabel?: string;
  /** Names what the switch does, e.g. "Wyłącz: Wonderwall". */
  'aria-label'?: string;
  disabled?: boolean;
  className?: string;
};

/**
 * On / off switch (canvas `UI-Switch`): yellow and glowing when on, grey when off, with the Tak / Nie text the
 * screen gives (i18n stays in the screen).
 * @param props - State, change handler, labels.
 * @returns a `<button role="switch">`.
 */
export const Switch = ({
  checked,
  onChange,
  onLabel,
  offLabel,
  'aria-label': ariaLabel,
  disabled,
  className,
}: SwitchProps): ReactNode => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    className={[styles.switch, className].filter(Boolean).join(' ')}
    onClick={() => onChange(!checked)}
  >
    <span className={styles.track}>
      <span className={styles.knob} />
    </span>
    {checked ? onLabel : offLabel}
  </button>
);
