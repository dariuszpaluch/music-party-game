import { useRef, type KeyboardEvent, type ReactNode } from 'react';

import { Icon, type IconName } from './Icon';
import styles from './Segmented.module.css';

export type SegmentedOption<V extends string> = {
  value: V;
  label: ReactNode;
  icon?: IconName;
  /** An orange count after the label, e.g. the number of unsure songs. */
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
  /** Height: sm 36, md 40, lg 44 px. */
  size?: 'sm' | 'md' | 'lg';
  /** Equal widths across the whole row. */
  full?: boolean;
  /** dark: on the screen background; raised: inside a panel. */
  track?: 'dark' | 'raised';
  /** Disables every option. */
  disabled?: boolean;
  className?: string;
};

/** How far each key moves the choice; Home and End are handled apart. */
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Pick one of a few options (canvas `UI-Segmented`, `DS-Segmented`): a radio group. Click picks; the arrow keys move
 * the choice and the focus (wrapping around), Home and End jump to the ends. Only the chosen option is in the tab order. A disabled option (or group) is skipped.
 * @param props - Options, the chosen value, the change handler and the look.
 * @returns the control.
 */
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

  /**
   * Picks an option and reports it when it is new.
   * @param index - Index of the option.
   */
  const pick = (index: number): void => {
    const next = options[index].value;
    if (next !== value) onChange(next);
  };

  /**
   * Moves the choice with the keyboard, skipping disabled options.
   * @param event - The key press on an option.
   * @param index - Index of that option.
   */
  const onKeyDown = (event: KeyboardEvent, index: number): void => {
    if (enabled.length === 0) return;
    const at = enabled.indexOf(index);
    const target =
      event.key === 'Home'
        ? enabled[0]
        : event.key === 'End'
          ? enabled[enabled.length - 1]
          : event.key in STEPS
            ? enabled[(at + STEPS[event.key] + enabled.length) % enabled.length]
            : undefined;
    if (target === undefined) return;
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
