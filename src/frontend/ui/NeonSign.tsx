import { type CSSProperties, useEffect, useState } from 'react';

import { DICTIONARY, type Dictionary, type Lang } from '../shared/i18n';
import styles from './NeonSign.module.css';
import { useReducedMotion } from './useReducedMotion';

export type NeonTone = 'hit' | 'miss' | 'steal' | 'gold' | 'pink';

/** After the letters strike on: `broken` lets the last letter come loose, `faulty` keeps one letter flickering. */
export type NeonMode = 'normal' | 'broken' | 'faulty' | 'tube';

export type NeonWord = keyof Dictionary['neonSigns'];

type NeonTextProps = { word: NeonWord; text?: undefined } | { text: string; word?: undefined };

export type NeonSignProps = NeonTextProps & {
  tone: NeonTone;
  mode?: NeonMode;
  lang?: Lang;
  /** In px. */
  size?: number;
  /** In seconds, before the first letter strikes. */
  delay?: number;
  /** Index of the letter that flickers in the `faulty` and `tube` modes. */
  faultyAt?: number;
  className?: string;
};

export const DROP_AFTER_S = 1.8;
const FAULTY_AFTER_S = 3.1;
/** Length of a sign in seconds, without its delay. */
export const NEON_DURATION_S: Record<NeonMode, number> = {
  normal: 1.9,
  faulty: 1.9,
  tube: 2,
  broken: DROP_AFTER_S + 1.6,
};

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

const useNeonFont = (): boolean => {
  const [ready, setReady] = useState(() => typeof document.fonts?.load !== 'function');
  useEffect(() => {
    if (ready) {
      return;
    }

    const done = (): void => setReady(true);
    document.fonts.load('1em Monoton').then(done, done);
  }, [ready]);

  return ready;
};

const lifecycleClass = (fontReady: boolean, reduced: boolean): string => {
  if (!fontReady) {
    return styles.pending;
  }

  return reduced ? styles.still : styles.live;
};

/** Screen readers read the word, not the letters. */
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
  const lifecycle = lifecycleClass(fontReady, reduced);
  const classes = [styles.sign, styles[tone], mode === 'tube' && styles.tube, lifecycle, className];

  return (
    <span role="img" aria-label={text} lang={lang} className={classes.filter(Boolean).join(' ')} style={style}>
      <span aria-hidden="true">
        {letters.map((ch, i) => (
          <span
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
