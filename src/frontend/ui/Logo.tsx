import type { ReactNode } from 'react';

import styles from './Logo.module.css';
import { useReducedMotion } from './useReducedMotion';

export type LogoProps = {
  /** sm: the phone (the sign in two lines); md: the TV; lg: start screens. */
  size?: 'sm' | 'md' | 'lg';
  /** false = the mark alone. */
  sign?: boolean;
  className?: string;
};

/** Width of the mark in px, as the canvas `UI-Logo` sets it (the phone mark is bigger, an owner check); its height is 46/40 of that. */
const MARK = { sm: 32, md: 30, lg: 46 } as const;

/**
 * The brand (canvas `UI-Logo`, `DS-Logo`): a neon jukebox arch with a spinning record, and the MUSIC PARTY sign in
 * Monoton. Both flicker briefly every few seconds; with reduced motion they stay lit and still.
 * @param props - Size, with or without the sign.
 * @returns the logo, one image named "Music Party".
 */
export const Logo = ({ size = 'md', sign = true, className }: LogoProps): ReactNode => {
  const still = useReducedMotion();
  const flicker = still ? '' : styles.flicker;
  const width = MARK[size];
  return (
    <div
      role="img"
      aria-label="Music Party"
      className={[styles.logo, styles[size], className].filter(Boolean).join(' ')}
    >
      <svg
        className={flicker}
        width={width}
        height={Math.round((width * 46) / 40)}
        viewBox="0 0 40 46"
        aria-hidden="true"
      >
        <g fill="none" strokeLinecap="round">
          <path className={styles.arch} d="M4 44V20a16 16 0 0 1 32 0v24z" stroke="#FB81B5" strokeWidth="2.4" />
          <g className={styles.recordGlow}>
            <circle cx="20" cy="20" r="9.5" stroke="#FFD23F" strokeWidth="2" />
            <g className={still ? undefined : styles.spin}>
              <circle cx="20" cy="20" r="5.5" stroke="#FFF6CF" strokeWidth="1.4" strokeDasharray="10 7" />
            </g>
          </g>
          <path className={styles.steps} d="M11 36h18M11 40h18" stroke="#B992FF" strokeWidth="1.8" />
        </g>
      </svg>
      {sign && (
        <span className={`${styles.sign} ${flicker}`} aria-hidden="true">
          <span className={styles.music}>MUSIC</span>
          <span className={styles.party}>PARTY</span>
        </span>
      )}
    </div>
  );
};
