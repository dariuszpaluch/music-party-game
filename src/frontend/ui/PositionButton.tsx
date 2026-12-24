import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import { Chip } from './Chip';
import { Icon } from './Icon';
import styles from './PositionButton.module.css';

/** `selection`: the player's Selection. `steal`: others may steal it. `stealing`: someone steals it now. */
export type PositionState = 'idle' | 'selection' | 'steal' | 'stealing';

export type PositionButtonProps = ComponentProps<'button'> & {
  /** `v` is upright (TV) and as high as its parent, `h` is a row (phone). */
  dir?: 'v' | 'h';
  state?: PositionState;
  color?: string;
  fill?: boolean;
  /** A chip on the top edge, in the colour of the state. */
  tag?: ReactNode;
};

export const PositionButton = ({
  dir = 'v',
  state = 'idle',
  color,
  fill = false,
  tag,
  className,
  style,
  children,
  ...rest
}: PositionButtonProps): ReactNode => {
  const stealing = state === 'steal' || state === 'stealing';

  return (
    <button
      type="button"
      aria-pressed={state === 'selection' || state === 'stealing'}
      {...rest}
      className={[styles.position, styles[dir], styles[state], fill && styles.fill, className]
        .filter(Boolean)
        .join(' ')}
      style={color ? ({ ...style, '--selection': color } as CSSProperties) : style}
    >
      {tag && (
        <span className={styles.tag}>
          <Chip size="sm" solid tone={stealing ? 'steal' : 'blue'} icon={stealing ? 'arrow-down' : undefined}>
            {tag}
          </Chip>
        </span>
      )}
      <Icon name="plus" size={dir === 'v' ? 20 : 18} strokeWidth={2.5} />
      {children}
    </button>
  );
};
