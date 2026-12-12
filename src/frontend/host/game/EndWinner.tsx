import type { CSSProperties, ReactNode } from 'react';

import { DICTIONARY } from '../../shared/i18n';
import { medalOf, type Medal } from '../../shared/medal';
import { useMediaQuery } from '../../shared/useMediaQuery';
import { Chip } from '../../ui/Chip';
import { NeonSign } from '../../ui/NeonSign';
import { Record as LedRecord } from '../../ui/Record';
import { nameSignSize, type Row } from './endScreen';
import styles from './EndWinner.module.css';

const t = DICTIONARY.pl;

/** The winner's record is 270 px; it shrinks on a short screen (a 720 px laptop) so the card fits, and grows on a 1080 px TV. */
const SHORT_SCREEN = '(max-height: 800px)';
const TALL_SCREEN = '(min-height: 1000px)';
const RECORD_SIZE = { tall: 340, normal: 270, short: 190 } as const;
/** The record slides out of its sleeve first; the name sign strikes on right after it. */
const NAME_DELAY_S = 1.3;
/** Notes and mini records that float up behind the winner (canvas `winNotes`): shape, colour token. */
const NOTES = [
  ['note', '--yellow'],
  ['beam', '--neon-yellow'],
  ['note', '--pink'],
  ['disc', '--blue'],
  ['note', '--green'],
  ['beam', '--purple'],
  ['note', '--yellow'],
  ['disc', '--neon-yellow'],
] as const;
const NOTE_COUNT = 16;
const NOTE_PATHS = {
  note: 'M10 3v11.3A3.6 3.6 0 1 0 12.2 17.6V8h5.3V3z',
  beam: 'M8 5.2 20 3v12.2a3.3 3.3 0 1 1-2.2-3.1V7.4l-7.6 1.5v8.4A3.3 3.3 0 1 1 8 14.2z',
} as const;

/**
 * The floating notes: each gets its place, size, colour, sway and delay from its index, so the same screen always
 * looks the same.
 * @returns the decorative layer (hidden with reduced motion).
 */
const FloatingNotes = (): ReactNode => (
  <span className={styles.notes} aria-hidden="true" data-testid="end-notes">
    {Array.from({ length: NOTE_COUNT }, (_, i) => {
      const [shape, color] = NOTES[i % NOTES.length]!;
      const size = shape === 'disc' ? 14 + (i % 3) * 3 : 18 + (i % 4) * 5;
      const duration = 4.2 + (i % 4) * 0.45;
      const style = {
        left: `${Math.round(((i * 37) % 100) * 0.92 + 3)}%`,
        width: size,
        height: size,
        color: `var(${color})`,
        '--sx': `${((i % 5) - 2) * 18}px`,
        '--r0': `${((i % 7) - 3) * 9}deg`,
        '--r1': `${((i % 5) - 2) * -14}deg`,
        animationDuration: `${duration.toFixed(2)}s`,
        animationDelay: `${((i * 0.41) % 4.2).toFixed(2)}s`,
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

/**
 * The winner's card (canvas `Host-End`): gold frame, "Złota płyta" chip, the record that slides out of its sleeve and
 * spins, the name as a neon sign and the notes floating up. A name is shrunk so the sign never wraps.
 * @param props - The first row of the ranking.
 * @returns the card.
 */
export const WinnerCard = ({ player, place }: Row): ReactNode => {
  const short = useMediaQuery(SHORT_SCREEN);
  const tall = useMediaQuery(TALL_SCREEN);
  const recordSize = short ? RECORD_SIZE.short : tall ? RECORD_SIZE.tall : RECORD_SIZE.normal;
  const name = player.name.toLocaleUpperCase('pl');
  const { cards, steals, right } = { cards: player.timeline.length, ...player.stats };
  return (
    <div className={styles.winner} data-testid="end-winner" data-place={place}>
      <FloatingNotes />
      <Chip tone="yellow" icon="music" className={styles.goldChip}>
        {t.endAwards.gold}
      </Chip>
      <div className={styles.sleeve} style={{ width: recordSize, height: recordSize }}>
        <span className={styles.glow} aria-hidden="true" />
        <LedRecord size={recordSize} tone="gold" player={player} />
      </div>
      <div className={styles.who}>
        <h1 className={styles.name} data-testid="end-winner-name">
          <NeonSign tone="gold" text={name} size={nameSignSize(name)} delay={NAME_DELAY_S} />
        </h1>
        <span className={styles.stats}>{t.endWins(cards, right, steals)}</span>
      </div>
    </div>
  );
};

/** Colour role of a medal on the end screen: the tint of the award text, the edge and the row. */
const MEDAL_CLASS: Record<Medal, string> = { gold: styles.gold!, silver: styles.silver!, bronze: styles.bronze! };

/**
 * A smaller card of ranking row 2 or 3. The record colour comes from the real place, so 1, 1, 3 gives gold, gold,
 * bronze.
 * @param props - The row and the seconds to wait before it fades in.
 * @returns the card.
 */
export const RunnerCard = ({ player, place, delay }: Row & { delay: number }): ReactNode => {
  const medal = medalOf(place) ?? 'bronze';
  return (
    <div
      className={`${styles.runner} ${MEDAL_CLASS[medal]}`}
      style={{ '--d': `${delay}s` } as CSSProperties}
      data-testid="end-runner"
      data-place={place}
      data-medal={medal}
    >
      <LedRecord size={76} tone={medal} player={player} />
      <div className={styles.runnerText}>
        <span className={styles.award}>{t.endAwards[medal]}</span>
        <span className={styles.runnerName}>{player.name}</span>
        <span className={styles.runnerCards}>{t.endCards(player.timeline.length)}</span>
      </div>
    </div>
  );
};

/** First runner appears this many seconds after the screen opens; the next ones follow every 0.25 s. */
const RUNNER_START_S = 0.9;
const RUNNER_STEP_S = 0.25;

/**
 * The small cards of ranking rows 2 and 3 (one card with two players). One card fills the whole width.
 * @param props - The runner rows (at most two).
 * @returns the cards.
 */
export const Runners = ({ rows }: { rows: Row[] }): ReactNode => (
  <div className={styles.runners} style={{ '--count': rows.length } as CSSProperties}>
    {rows.map((row, i) => (
      <RunnerCard key={row.player.id} {...row} delay={RUNNER_START_S + i * RUNNER_STEP_S} />
    ))}
  </div>
);
