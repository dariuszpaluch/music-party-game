import { useId, type ComponentProps, type ReactNode } from 'react';

import styles from './Forms.module.css';
import { Icon } from './Icon';

export type SelectProps = Omit<ComponentProps<'select'>, 'size'> & {
  /** Without it give `aria-label`. */
  label?: ReactNode;
  size?: 'md' | 'lg';
  highlight?: boolean;
};

export const Select = ({
  label,
  size = 'md',
  highlight = false,
  className,
  children,
  id,
  ...rest
}: SelectProps): ReactNode => {
  const autoId = useId();
  const selectId = id ?? autoId;

  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      {label && (
        <label htmlFor={selectId} className={styles.label}>
          {label}
        </label>
      )}
      <span className={styles.selectBox}>
        <select
          {...rest}
          id={selectId}
          className={[styles.select, styles[size], highlight && styles.highlight].filter(Boolean).join(' ')}
        >
          {children}
        </select>
        <Icon name="chevron-down" size={18} />
      </span>
    </div>
  );
};
