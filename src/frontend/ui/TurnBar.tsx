import type { ComponentProps, ReactNode } from 'react';

import { DICTIONARY, type Lang } from '../shared/i18n';
import { useCountdown, type Running } from '../shared/useCountdown';
import { NeonSign, type NeonTone, type NeonWord } from './NeonSign';
import { TimerRing, type TimerTone } from './TimerRing';
import styles from './TurnBar.module.css';

/** `yellow` = my turn (TWOJA TURA), `lime` = my steal (KRADNIESZ!). Lime only ever means a steal. */
export type TurnBarTone = 'yellow' | 'lime';

/** A running clock of the view (`ClockView`, or the steal window): the bar counts it down itself. */
export type TurnBarClock = Running & { durationMs: number };

/** The sign, its neon colour and the ring colour of each tone. */
const TONES: Record<TurnBarTone, { word: NeonWord; neon: NeonTone; ring: TimerTone }> = {
  yellow: { word: 'yourTurn', neon: 'gold', ring: 'turn' },
  lime: { word: 'steal', neon: 'steal', ring: 'steal' },
};

/** The canvas makes the 7th letter (spaces not counted) the faulty one. */
const FAULTY_LETTER = 6;
const SIGN_PX = 22;

export type TurnBarProps = Omit<ComponentProps<'div'>, 'children'> & {
  tone: TurnBarTone;
  /** The line under the sign ("Gdzie pasuje piosenka?", "Wybierz miejsce"). */
  sub: ReactNode;
  /** The clock of the ring; null shows no ring. */
  clock: TurnBarClock | null;
  /** The language of the sign (default `pl`). */
  lang?: Lang;
};

/**
 * Place in `text` of the n-th letter, spaces not counted. A shorter sign gives its last letter.
 * @param text - The sign.
 * @param n - 0-based letter number.
 * @returns the index, or -1 for an empty text.
 */
const letterIndex = (text: string, n: number): number => {
  const letters = Array.from(text).flatMap((ch, i) => (ch === ' ' ? [] : [i]));
  return letters[Math.min(n, letters.length - 1)] ?? -1;
};

/**
 * The ring of the bar; a component of its own so the countdown re-renders only the ring.
 * @param props - The clock and the ring colour.
 * @returns the 52 px ring.
 */
const Ring = ({ clock, tone }: { clock: TurnBarClock; tone: TimerTone }): ReactNode => (
  <TimerRing size="sm" tone={tone} leftMs={useCountdown(clock)} totalMs={clock.durationMs} />
);

/**
 * The phone turn bar (canvas `UI-TurnBar`, `DS-TurnBar`): "it is my move now". A dark tinted box, a neon sign that
 * strikes on letter by letter (the 7th letter is faulty), a sub line and a 52 px ring of the running clock. Native div
 * props (`data-testid`, `className`) pass through.
 * @param props - Tone, sub line, clock, language and native div props.
 * @returns the bar.
 */
export const TurnBar = ({ tone, sub, clock, lang = 'pl', className, ...rest }: TurnBarProps): ReactNode => {
  const { word, neon, ring } = TONES[tone];
  return (
    <div {...rest} className={[styles.bar, styles[tone], className].filter(Boolean).join(' ')}>
      {clock && <Ring clock={clock} tone={ring} />}
      <div className={styles.text}>
        <NeonSign
          tone={neon}
          word={word}
          lang={lang}
          mode="faulty"
          size={SIGN_PX}
          faultyAt={letterIndex(DICTIONARY[lang].neonSigns[word], FAULTY_LETTER)}
          className={styles.sign}
        />
        <span className={styles.sub}>{sub}</span>
      </div>
    </div>
  );
};
