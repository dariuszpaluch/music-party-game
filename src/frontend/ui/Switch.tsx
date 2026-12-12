import type { ComponentProps, ReactNode } from 'react';

import styles from './Forms.module.css';

type SwitchOwnProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Text next to the switch when on, e.g. "Tak". */
  onLabel?: string;
  /** Text next to the switch when off, e.g. "Nie". */
  offLabel?: string;
};

/** The name must not flip with the state, so the on / off text never names the switch. */
type SwitchName =
  | { 'aria-label': string; 'aria-labelledby'?: string }
  | { 'aria-label'?: string; 'aria-labelledby': string };

export type SwitchProps = SwitchOwnProps &
  SwitchName &
  Omit<ComponentProps<'button'>, 'onChange' | 'role' | 'type' | 'children' | 'aria-checked' | keyof SwitchName>;

/**
 * On / off switch (canvas `UI-Switch`): yellow and glowing when on, grey when off, with the Tak / Nie text the
 * screen gives (i18n stays in the screen). Native button props pass through; the name is `aria-label` or
 * `aria-labelledby` and the on / off text is hidden from screen readers.
 * @param props - State, change handler, labels and the native button props.
 * @returns a `<button role="switch">`.
 */
export const Switch = ({ checked, onChange, onLabel, offLabel, className, ...rest }: SwitchProps): ReactNode => (
  <button
    {...rest}
    type="button"
    role="switch"
    aria-checked={checked}
    className={[styles.switch, className].filter(Boolean).join(' ')}
    onClick={(event) => {
      rest.onClick?.(event);
      if (!event.defaultPrevented) onChange(!checked);
    }}
  >
    <span className={styles.track}>
      <span className={styles.knob} />
    </span>
    <span aria-hidden="true">{checked ? onLabel : offLabel}</span>
  </button>
);
