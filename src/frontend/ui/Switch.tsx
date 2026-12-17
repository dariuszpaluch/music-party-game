import type { ComponentProps, ReactNode } from 'react';

import styles from './Forms.module.css';

type SwitchOwnProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  onLabel?: string;
  offLabel?: string;
};

/** The name must not flip with the state, so the on / off text never names the switch. */
type SwitchName =
  | { 'aria-label': string; 'aria-labelledby'?: string }
  | { 'aria-label'?: string; 'aria-labelledby': string };

export type SwitchProps = SwitchOwnProps &
  SwitchName &
  Omit<ComponentProps<'button'>, 'onChange' | 'role' | 'type' | 'children' | 'aria-checked' | keyof SwitchName>;

/** The name is `aria-label` or `aria-labelledby` and the on / off text is hidden from screen readers (i18n stays in the screen). */
export const Switch = ({ checked, onChange, onLabel, offLabel, className, ...rest }: SwitchProps): ReactNode => (
  <button
    {...rest}
    type="button"
    role="switch"
    aria-checked={checked}
    className={[styles.switch, className].filter(Boolean).join(' ')}
    onClick={(event) => {
      rest.onClick?.(event);

      if (!event.defaultPrevented) {
        onChange(!checked);
      }
    }}
  >
    <span className={styles.track}>
      <span className={styles.knob} />
    </span>
    <span aria-hidden="true">{checked ? onLabel : offLabel}</span>
  </button>
);
