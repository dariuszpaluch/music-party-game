import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import type { PublicCard } from '../../shared/game';
import { yearColor } from '../shared/timeline';
import { NOTE_PATH } from './FloatingNotes';
import styles from './SongCard.module.css';
import { useReducedMotion } from './useReducedMotion';

export type SongCardSize = 'xxs' | 'xs' | 'sm' | 'md' | 'lg';

export type SongCardProps = Omit<ComponentProps<'div'>, 'title'> & {
  size?: SongCardSize;
  glow?: boolean;
} & ({ card: PublicCard; hidden?: false } | { card?: undefined; hidden: true });

const NOTES = [
  ['pink', '13%', 0.17, 0, 8],
  ['blue', '58%', 0.145, 0.9, -10],
  ['purple', '37%', 0.16, 1.8, 6],
] as const;

/** `hidden` shows the back, so the card gives nothing of the song before the reveal. */
export const SongCard = ({
  card,
  hidden = false,
  size = 'md',
  glow = false,
  className,
  style,
  children,
  ...rest
}: SongCardProps): ReactNode => {
  const reduced = useReducedMotion();
  const classes = [styles.card, styles[size], hidden && styles.back, glow && styles.glow, className]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      {...rest}
      className={classes}
      style={card ? ({ ...style, '--year': yearColor(card.year) } as CSSProperties) : style}
    >
      {card && !hidden ? (
        <>
          <span className={styles.artist}>{card.artist}</span>
          <span className={styles.year}>{card.year}</span>
          <span className={styles.title}>{card.title}</span>
        </>
      ) : (
        <>
          {!reduced &&
            NOTES.map(([tone, left, share, delay, drift]) => (
              <svg
                key={tone}
                className={`${styles.note} ${styles[tone]}`}
                viewBox="0 0 24 24"
                aria-hidden="true"
                style={{ left, '--share': share, '--delay': `${delay}s`, '--drift': `${drift}px` } as CSSProperties}
              >
                <path d={NOTE_PATH} />
              </svg>
            ))}
          <span className={styles.mark}>?</span>
        </>
      )}
      {children}
    </div>
  );
};

export type YearFillProps = {
  /** Null is an empty place. */
  year: number | null;
  /** In px. */
  radius?: number;
  halo?: boolean;
  glow?: boolean;
  className?: string;
};

/** A layer that fills its nearest positioned parent, with the colour of the year and no text. */
export const YearFill = ({ year, radius = 4, halo = false, glow = false, className }: YearFillProps): ReactNode => (
  <span
    className={[styles.fill, year !== null && halo && styles.halo, glow && styles.glow, className]
      .filter(Boolean)
      .join(' ')}
    style={{ borderRadius: radius, ...(year !== null && { '--year': yearColor(year) }) } as CSSProperties}
    aria-hidden="true"
  />
);
