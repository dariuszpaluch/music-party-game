import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import type { PublicCard } from '../../shared/game';
import { yearColor } from '../shared/timeline';
import { NOTE_PATH } from './FloatingNotes';
import styles from './SongCard.module.css';
import { useReducedMotion } from './useReducedMotion';

/** xxs 60x64 (year only), xs 80x96, sm 92x118 (phone, a full timeline), md 132x150 (TV), lg 180x210. */
export type SongCardSize = 'xxs' | 'xs' | 'sm' | 'md' | 'lg';

export type SongCardProps = Omit<ComponentProps<'div'>, 'title'> & {
  size?: SongCardSize;
  /** A neon frame in the card's own colour (just placed, stolen, picked). */
  glow?: boolean;
} & ({ card: PublicCard; hidden?: false } | { card?: undefined; hidden: true });

/** The floating notes on the back of a card: colour, left edge, size share of the width, delay (s), drift (px). */
const NOTES = [
  ['pink', '13%', 0.17, 0, 8],
  ['blue', '58%', 0.145, 0.9, -10],
  ['purple', '37%', 0.16, 1.8, 6],
] as const;

/**
 * A song on a timeline (canvas `UI-SongCard`, `DS-SongCards`): artist, year and title on the colour of the year.
 * `hidden` shows the back before the reveal: a glowing "?" with notes floating up. Native div props (`data-testid`,
 * `data-flip`) and children (extra marks over the card) pass through.
 * @param props - The card (or `hidden`), size, glow and native div props.
 * @returns the card.
 */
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
  /** The year; null = an empty place (a slot of a bar). */
  year: number | null;
  /** Corner radius in px (default 4). */
  radius?: number;
  /** A soft glow in the year colour. */
  halo?: boolean;
  /** The neon frame of a card (the big cards of the intro). */
  glow?: boolean;
  className?: string;
};

/**
 * Only the colour of a year, no text (canvas `UI-SongCard shape="fill"`): a layer that fills its nearest positioned
 * parent. For year tags, timeline rows and the card bars, so the year colours live in one place.
 * @param props - Year, radius, halo and glow.
 * @returns the layer.
 */
export const YearFill = ({ year, radius = 4, halo = false, glow = false, className }: YearFillProps): ReactNode => (
  <span
    className={[styles.fill, year !== null && halo && styles.halo, glow && styles.glow, className]
      .filter(Boolean)
      .join(' ')}
    style={{ borderRadius: radius, ...(year !== null && { '--year': yearColor(year) }) } as CSSProperties}
    aria-hidden="true"
  />
);
