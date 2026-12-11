import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import { Chip, type ChipTone } from './Chip';
import styles from './GapSlot.module.css';
import { Icon } from './Icon';

/** `idle` grey, `picked` the player's choice (their colour), `steal` others may steal it (dim lime), `stealing` lime. */
export type GapState = 'idle' | 'picked' | 'steal' | 'stealing';

export type GapSlotProps = ComponentProps<'button'> & {
  /** `v` upright between the cards (TV), `h` a row between the cards (phone). */
  dir?: 'v' | 'h';
  state?: GapState;
  /** The player's colour for `picked` (default blue on the TV, white on the phone). */
  color?: string;
  /** `picked` and `stealing` as a solid fill (phone). */
  fill?: boolean;
  /** A label above the gap on the TV (who picked it); lime with an arrow in the steal states. */
  tag?: ReactNode;
  tagTone?: ChipTone;
};

/**
 * A gap between two cards on a timeline, where the song can go (canvas `UI-GapSlot`, `DS-GapSlots`). A button:
 * `aria-pressed` when picked or stolen. Children are its text ("Tutaj", a name, the years). Native button props pass.
 * @param props - Direction, state, colour, fill, the tag and native button props.
 * @returns the `<button>`.
 */
export const GapSlot = ({
  dir = 'v',
  state = 'idle',
  color,
  fill = false,
  tag,
  tagTone = 'blue',
  className,
  style,
  children,
  ...rest
}: GapSlotProps): ReactNode => {
  const stealing = state === 'steal' || state === 'stealing';
  return (
    <button
      type="button"
      aria-pressed={state === 'picked' || state === 'stealing'}
      {...rest}
      className={[styles.gap, styles[dir], styles[state], fill && styles.fill, className].filter(Boolean).join(' ')}
      style={color ? ({ ...style, '--pick': color } as CSSProperties) : style}
    >
      {tag && dir === 'v' && (
        <span className={styles.tag}>
          <Chip size="sm" solid tone={stealing ? 'steal' : tagTone} icon={stealing ? 'arrow-down' : undefined}>
            {tag}
          </Chip>
        </span>
      )}
      <Icon name="plus" size={dir === 'v' ? 20 : 18} strokeWidth={2.5} />
      {children}
    </button>
  );
};
