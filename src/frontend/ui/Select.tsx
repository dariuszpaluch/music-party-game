import type { ComponentProps, ReactNode } from 'react';

import styles from './Forms.module.css';

export type SelectProps = Omit<ComponentProps<'select'>, 'size'> & {
  /** Text above the list. Without it give `aria-label`. */
  label?: ReactNode;
  /** Height: md 44, lg 48. */
  size?: 'md' | 'lg';
  /** A white frame: the setting to change first (e.g. the speaker). */
  highlight?: boolean;
};

/**
 * Native drop-down list (canvas `UI-Select`): speaker, deck filter. The options are `<option>` children; native
 * select props pass through.
 * @param props - Label, look, options and the native select props.
 * @returns the list with its label.
 */
export const Select = ({
  label,
  size = 'md',
  highlight = false,
  className,
  children,
  ...rest
}: SelectProps): ReactNode => (
  <label className={[styles.field, className].filter(Boolean).join(' ')}>
    {label && <span className={styles.label}>{label}</span>}
    <select
      {...rest}
      className={[styles.select, styles[size], highlight && styles.highlight].filter(Boolean).join(' ')}
    >
      {children}
    </select>
  </label>
);
