import { type CSSProperties, useEffect, useState } from 'react';

import { DICTIONARY, type Dictionary, type Lang } from '../shared/i18n';
import styles from './NeonSign.module.css';
import { useReducedMotion } from './useReducedMotion';

/**
 * Who the sign speaks for: teal for a hit, red for a miss, lime for a steal. `gold` (the winner's name) and `pink`
 * (the "Lista przebojów" heading) are the canvas colours of the end screen, not game states.
 */
export type NeonTone = 'hit' | 'miss' | 'steal' | 'gold' | 'pink';

/**
 * - `normal`: the letters strike on one by one.
 * - `broken`: after that the last letter comes loose, swings down, sparks and hangs (PUDŁO on the TV).
 * - `faulty`: after that one letter keeps flickering (the phone result).
 * - `tube`: the word sits in a glowing tube frame, tilted (the "kradnie!" tube).
 */
export type NeonMode = 'normal' | 'broken' | 'faulty' | 'tube';

/** The words of the signs: a key of `neonSigns` in the dictionary. */
export type NeonWord = keyof Dictionary['neonSigns'];

/** The text of a sign: a fixed word of the dictionary, or free text (a player's name; it takes no language). */
type NeonTextProps = { word: NeonWord; text?: undefined } | { text: string; word?: undefined };

export type NeonSignProps = NeonTextProps & {
  tone: NeonTone;
  mode?: NeonMode;
  /** The language of the word. The TV is Polish; a phone follows its own language. */
  lang?: Lang;
  /** Font size in px. Pick it so the longest word fits its place. */
  size?: number;
  /** Seconds to wait before the first letter strikes. */
  delay?: number;
  /** Place in the text of the letter that flickers in the `faulty` and `tube` modes (default the 4th letter). */
  faultyAt?: number;
  className?: string;
};

/** Seconds from the start of the sign: the last letter of a broken sign comes loose, and a faulty letter starts to flicker. */
export const DROP_AFTER_S = 1.8;
const FAULTY_AFTER_S = 3.1;
/** Length of a sign without its delay: the last letter strikes at about 1 s and takes 0.9 s; the drop takes 1.6 s. */
export const NEON_DURATION_S: Record<NeonMode, number> = {
  normal: 1.9,
  faulty: 1.9,
  tube: 2,
  broken: DROP_AFTER_S + 1.6,
};

/** Each letter strikes a little out of step, like an old tube warming up. */
const JITTER_S = [0, 0.22, 0.07, 0.38, 0.14, 0.04, 0.28, 0.17, 0.1];
const LETTER_STEP_S = 0.11;
const TUBE_LEAD_S = 0.1;
const SPARKS = [
  [-18, -26],
  [14, -30],
  [26, -8],
  [-10, 22],
  [22, 18],
  [-26, 4],
];

/**
 * Tells when the Monoton font is ready. The fallback font has another width, so a sign drawn before that would jump.
 * A browser without the font API (a test) or a failed load counts as ready, so the sign is never lost.
 * @returns true when the sign can be drawn.
 */
const useNeonFont = (): boolean => {
  const [ready, setReady] = useState(() => typeof document.fonts?.load !== 'function');
  useEffect(() => {
    if (ready) return;
    const done = (): void => setReady(true);
    document.fonts.load('1em Monoton').then(done, done);
  }, [ready]);
  return ready;
};

/**
 * A neon word sign (canvas `Host-Reveal-Anim`, `Host-Steal`, `Phone-Result`): Monoton letters that strike on one by one
 * with a stutter. Only colour and shadow animate, so the width never changes. With reduced motion it shows lit and
 * still (a broken sign hangs tilted). Screen readers read the word, not the letters.
 * @param props - Tone, word (or free `text`, which wins) and mode; optional language, size, delay and faulty letter.
 * @returns the sign.
 */
export const NeonSign = ({
  tone,
  word,
  text: freeText,
  mode = 'normal',
  lang = 'pl',
  size = 58,
  delay = 0,
  faultyAt: faultyLetter,
  className,
}: NeonSignProps) => {
  const reduced = useReducedMotion();
  const fontReady = useNeonFont();
  const text = freeText ?? DICTIONARY[lang].neonSigns[word];
  const letters = Array.from(text);
  const base = delay + (mode === 'tube' ? TUBE_LEAD_S : 0);
  const faultyAt = mode === 'faulty' || mode === 'tube' ? (faultyLetter ?? Math.min(3, letters.length - 1)) : -1;
  const dropAt = mode === 'broken' ? letters.length - 1 : -1;
  const style = {
    fontSize: size,
    '--d': `${delay}s`,
    '--in': `${Math.max(0, delay - 0.3)}s`,
    '--drop': `${delay + DROP_AFTER_S}s`,
    '--faulty': `${delay + FAULTY_AFTER_S}s`,
  } as CSSProperties;
  const classes = [
    styles.sign,
    styles[tone],
    mode === 'tube' && styles.tube,
    !fontReady ? styles.pending : reduced ? styles.still : styles.live,
    className,
  ];

  return (
    <span role="img" aria-label={text} lang={lang} className={classes.filter(Boolean).join(' ')} style={style}>
      <span aria-hidden="true">
        {letters.map((ch, i) => (
          <span
            // The word is fixed text, so a letter is identified by its place
            key={i}
            className={[styles.letter, i === faultyAt && styles.faulty, i === dropAt && styles.drop]
              .filter(Boolean)
              .join(' ')}
            style={
              { '--ld': `${(base + i * LETTER_STEP_S + JITTER_S[i % JITTER_S.length]!).toFixed(2)}s` } as CSSProperties
            }
          >
            {ch}
          </span>
        ))}
      </span>
      {mode === 'broken' && !reduced && (
        <span className={styles.sparks} aria-hidden="true">
          {SPARKS.map(([x, y]) => (
            <i key={`${x}${y}`} style={{ '--sx': `${x}px`, '--sy': `${y}px` } as CSSProperties} />
          ))}
        </span>
      )}
    </span>
  );
};
