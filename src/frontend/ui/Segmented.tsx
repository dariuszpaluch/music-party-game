import { useRef, type KeyboardEvent, type ReactNode } from 'react';

import { Icon, type IconName } from './Icon';
import styles from './Segmented.module.css';

export type SegmentedOption<V extends string> = {
  value: V;
  label: ReactNode;
  icon?: IconName;
  /** An orange count after the label, e.g. the number of unsure songs. */
  badge?: ReactNode;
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
  className?: string;
};

/** How far each key moves the choice; Home and End are handled apart. */
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Pick one of a few options (canvas `UI-Segmented`, `DS-Segmented`): a radio group. Click picks; the arrow keys move
 * the choice and the focus (wrapping around), Home and End jump to the ends. Only the chosen option is in the tab order.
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
  className,
}: SegmentedProps<V>): ReactNode => {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const wide = tone === 'accent' || options.some((option) => option.icon);
  // With no option chosen the first one takes the tab stop, so the group stays reachable by keyboard
  const tabStop = options.some((option) => option.value === value) ? value : options[0]?.value;

  /**
   * Picks an option and reports it when it is new.
   * @param index - Index of the option.
   */
  const pick = (index: number): void => {
    const next = options[index].value;
    if (next !== value) onChange(next);
  };

  /**
   * Moves the choice with the keyboard.
   * @param event - The key press on an option.
   * @param index - Index of that option.
   */
  const onKeyDown = (event: KeyboardEvent, index: number): void => {
    const last = options.length - 1;
    const target =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : event.key in STEPS
            ? (index + STEPS[event.key] + options.length) % options.length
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
            tabIndex={option.value === tabStop ? 0 : -1}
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
