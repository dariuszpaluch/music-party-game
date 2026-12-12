import { useId, useState, type ChangeEvent, type ComponentProps, type ReactNode } from 'react';

import { Icon, type IconName } from './Icon';
import styles from './Input.module.css';

export type InputProps = Omit<ComponentProps<'input'>, 'size'> & {
  /** Text above the field. Without it give `aria-label`. */
  label?: ReactNode;
  /** Grey line under the field. */
  hint?: ReactNode;
  /** Red frame and a red line under the field (replaces the hint). */
  error?: string;
  /** Orange frame, e.g. a year in conflict. */
  warn?: boolean;
  /** Height: sm 40 (numbers in settings), md 48, lg 56 (the name on the phone). */
  size?: 'sm' | 'md' | 'lg';
  /** page: a field on the screen background; panel: a darker field inside a panel. */
  tone?: 'page' | 'panel';
  /** An icon on the left, e.g. `search`. */
  icon?: IconName;
  /** Shows "3 / 10" inside the field; needs `maxLength`. Works with `value` and with `defaultValue`. */
  counter?: boolean;
};

/**
 * Text and number field (canvas `UI-Input`, `DS-Input`): label, hint, counter, a yellow frame while typing, red or
 * orange frames for an error or a warning. Native input props pass through.
 * @param props - Label, hint, error, look and the native input props.
 * @returns the field with its label.
 */
export const Input = ({
  label,
  hint,
  error,
  warn = false,
  size = 'md',
  tone = 'page',
  icon,
  counter = false,
  className,
  id,
  onChange,
  ...rest
}: InputProps): ReactNode => {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-note`;
  const note = error || hint;
  // An uncontrolled field has no `value` prop, so the counter follows the typing itself
  const [typed, setTyped] = useState(String(rest.defaultValue ?? '').length);
  const length = rest.value === undefined ? typed : String(rest.value).length;
  const showCounter = counter && rest.maxLength !== undefined;
  const describedBy = [rest['aria-describedby'], note ? hintId : undefined].filter(Boolean).join(' ') || undefined;
  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setTyped(event.target.value.length);
    onChange?.(event);
  };
  return (
    <div className={[styles.field, styles[size], className].filter(Boolean).join(' ')}>
      {label && (
        <label htmlFor={inputId} className={styles.label}>
          {label}
        </label>
      )}
      <span className={styles.box}>
        {icon && (
          <span className={styles.icon}>
            <Icon name={icon} size={18} />
          </span>
        )}
        <input
          inputMode={rest.type === 'number' ? 'numeric' : undefined}
          {...rest}
          id={inputId}
          onChange={handleChange}
          className={[
            styles.input,
            styles[tone],
            icon && styles.withIcon,
            showCounter && styles.withCounter,
            error ? styles.error : warn && styles.warn,
          ]
            .filter(Boolean)
            .join(' ')}
          aria-invalid={error || warn ? true : undefined}
          aria-describedby={describedBy}
        />
        {showCounter && (
          <span className={styles.counter} data-full={length >= (rest.maxLength ?? 0)} aria-hidden="true">
            {length} / {rest.maxLength}
          </span>
        )}
      </span>
      {note && (
        <span id={hintId} className={error ? styles.errorText : styles.hint} role={error ? 'alert' : undefined}>
          {note}
        </span>
      )}
    </div>
  );
};
