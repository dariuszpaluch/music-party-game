import type { CSSProperties, ReactNode } from 'react';

import styles from './FloatingNotes.module.css';

/** The shapes that float: a note, a pair of beamed notes, a tiny LED disc. */
export type NoteShape = 'note' | 'beam' | 'disc';

/** The music note shape (24x24 viewBox); `SongCard` draws it too. */
export const NOTE_PATH = 'M10 3v11.3A3.6 3.6 0 1 0 12.2 17.6V8h5.3V3z';

const NOTE_PATHS = {
  note: NOTE_PATH,
  beam: 'M8 5.2 20 3v12.2a3.3 3.3 0 1 1-2.2-3.1V7.4l-7.6 1.5v8.4A3.3 3.3 0 1 1 8 14.2z',
} as const;

export type FloatingNotesProps = {
  /** How many pieces float. */
  count: number;
  /** CSS colours, used in turn. */
  colors: readonly string[];
  /** The shapes, used in turn. */
  shapes: readonly NoteShape[];
  /** Base seconds of one rise (each piece adds up to 1.35 s). */
  seconds: number;
  /** How far a piece rises in px (default 520). */
  rise?: number;
  /** Cover the whole viewport instead of the nearest positioned parent. */
  fixed?: boolean;
  'data-testid'?: string;
};

/**
 * Notes, beamed notes and tiny discs that float up and sway like sound (canvas `mp-notes`). Each piece gets its place,
 * size, colour, sway and delay from its index, so the same screen always looks the same. Decorative; hidden with
 * reduced motion.
 * @param props - Count, colours, shapes and timing.
 * @returns the layer; it never blocks a tap.
 */
export const FloatingNotes = ({
  count,
  colors,
  shapes,
  seconds,
  rise = 520,
  fixed = false,
  'data-testid': testId,
}: FloatingNotesProps): ReactNode => (
  <span
    className={`${styles.notes} ${fixed ? styles.fixed : ''}`}
    aria-hidden="true"
    data-testid={testId}
    data-count={count}
  >
    {Array.from({ length: count }, (_, i) => {
      const shape = shapes[i % shapes.length]!;
      const size = shape === 'disc' ? 14 + (i % 3) * 3 : 18 + (i % 4) * 5;
      const style = {
        left: `${Math.round(((i * 37) % 100) * 0.92 + 3)}%`,
        width: size,
        height: size,
        color: colors[i % colors.length],
        '--h': `${rise}px`,
        '--sx': `${((i % 5) - 2) * 18}px`,
        '--r0': `${((i % 7) - 3) * 9}deg`,
        '--r1': `${((i % 5) - 2) * -14}deg`,
        animationDuration: `${(seconds + (i % 4) * 0.45).toFixed(2)}s`,
        animationDelay: `${((i * 0.41) % seconds).toFixed(2)}s`,
      } as CSSProperties;
      return (
        <i key={i} style={style}>
          <svg viewBox="0 0 24 24" width="100%" height="100%">
            {shape === 'disc' ? (
              <g fill="none" stroke="currentColor">
                <circle cx="12" cy="12" r="9.5" fill="var(--sunken)" strokeWidth="2" />
                <circle cx="12" cy="12" r="6" strokeWidth="1" strokeDasharray="4 3" opacity=".8" />
                <circle cx="12" cy="12" r="2.6" strokeWidth="1.4" />
              </g>
            ) : (
              <path d={NOTE_PATHS[shape]} fill="currentColor" />
            )}
          </svg>
        </i>
      );
    })}
  </span>
);
