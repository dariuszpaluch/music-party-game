import type { ComponentProps, ReactNode } from 'react';

import styles from './Forms.module.css';

export type CheckboxProps = Omit<ComponentProps<'input'>, 'type'> & {
  /** Text after the box. Without it give `aria-label`. */
  label?: ReactNode;
};

/**
 * Tick box in the yellow accent (canvas `UI-Checkbox`). Native checkbox props pass through.
 * @param props - Label and the native input props (`checked`, `disabled`, `onChange`…).
 * @returns the box with its label.
 */
export const Checkbox = ({ label, className, ...rest }: CheckboxProps): ReactNode => (
  <label className={[styles.check, label !== undefined && styles.checkLabelled, className].filter(Boolean).join(' ')}>
    <input {...rest} type="checkbox" className={styles.box} />
    {label}
  </label>
);
