import { useRef, type KeyboardEvent, type ReactNode } from 'react';

import { Icon, type IconName } from './Icon';
import styles from './Segmented.module.css';

export type SegmentedOption<V extends string> = {
  value: V;
  label: ReactNode;
  icon?: IconName;
  badge?: ReactNode;
  disabled?: boolean;
};

export type SegmentedProps<V extends string> = {
  options: readonly SegmentedOption<V>[];
  value: V;
  onChange: (value: V) => void;
  'aria-label': string;
  /** light: white pick (language, mode); accent: yellow glowing pick (tabs). */
  tone?: 'light' | 'accent';
  shape?: 'pill' | 'rounded';
  size?: 'sm' | 'md' | 'lg';
  full?: boolean;
  /** dark: on the screen background; raised: inside a panel. */
  track?: 'dark' | 'raised';
  disabled?: boolean;
  className?: string;
};

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

const targetOf = (key: string, at: number, enabled: number[]): number | undefined => {
  if (key === 'Home') {
    return enabled[0];
  }

  if (key === 'End') {
    return enabled[enabled.length - 1];
  }

  return key in STEPS ? enabled[(at + STEPS[key] + enabled.length) % enabled.length] : undefined;
};

/** A radio group: the arrow keys move the choice and the focus (wrapping around), Home and End jump to the ends.
 * Only the chosen option is in the tab order. A disabled option (or group) is skipped. */
export const Segmented = <V extends string>({
  options,
  value,
  onChange,
  'aria-label': ariaLabel,
  tone = 'light',
  shape = 'pill',
  size = 'md',
  full = false,
  track = 'dark',
  disabled = false,
  className,
}: SegmentedProps<V>): ReactNode => {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const wide = tone === 'accent' || options.some((option) => option.icon);
  const isOff = (index: number): boolean => disabled || Boolean(options[index].disabled);
  const enabled = options.map((_, index) => index).filter((index) => !isOff(index));
  // With no (enabled) option chosen the first enabled one takes the tab stop, so the group stays reachable by keyboard
  const chosen = options.findIndex((option) => option.value === value);
  const tabStop = chosen >= 0 && !isOff(chosen) ? chosen : enabled[0];

  const pick = (index: number): void => {
    const next = options[index].value;

    if (next !== value) {
      onChange(next);
    }
  };

  const onKeyDown = (event: KeyboardEvent, index: number): void => {
    if (enabled.length === 0) {
      return;
    }

    const at = enabled.indexOf(index);
    const target = targetOf(event.key, at, enabled);

    if (target === undefined) {
      return;
    }

    event.preventDefault();
    pick(target);
    buttons.current[target]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={[
        styles.group,
        styles[tone],
        styles[size],
        styles[shape],
        track === 'raised' && styles.raised,
        full && styles.full,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {options.map((option, index) => {
        const checked = option.value === value;

        return (
          <button
            key={option.value}
            ref={(button) => {
              buttons.current[index] = button;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={index === tabStop ? 0 : -1}
            disabled={isOff(index)}
            className={[styles.option, wide && styles.wide].filter(Boolean).join(' ')}
            onClick={() => pick(index)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.icon && <Icon name={option.icon} size={18} />}
            {option.label}
            {option.badge !== undefined && <span className={styles.badge}>{option.badge}</span>}
          </button>
        );
      })}
    </div>
  );
};
