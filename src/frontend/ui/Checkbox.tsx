import type { ComponentProps, ReactNode } from 'react';

import styles from './Forms.module.css';

export type CheckboxProps = Omit<ComponentProps<'input'>, 'type'> & {
  /** Text after the box. Without it give `aria-label`. */
  label?: ReactNode;
};

export const Checkbox = ({ label, className, ...rest }: CheckboxProps): ReactNode => (
  <label className={[styles.check, label !== undefined && styles.checkLabelled, className].filter(Boolean).join(' ')}>
    <input {...rest} type="checkbox" className={styles.box} />
    {label}
  </label>
);
