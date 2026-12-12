import { useId, type ComponentProps, type ReactNode } from 'react';

import styles from './Forms.module.css';
import { Icon } from './Icon';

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
      {/* The browser's own arrow sits on the frame line: an icon inside the padding replaces it */}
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
