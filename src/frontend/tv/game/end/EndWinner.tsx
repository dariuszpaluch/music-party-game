import type { CSSProperties, ReactNode } from 'react';

import { medalOf, type Medal } from '../../../shared/medal';
import type { Row } from '../../../shared/standingRows';
import { Chip } from '../../../ui/Chip';
import { FloatingNotes } from '../../../ui/FloatingNotes';
import { Icon } from '../../../ui/Icon';
import { NeonSign } from '../../../ui/NeonSign';
import { Record as LedRecord } from '../../../ui/Record';
import { useMediaQuery } from '../../../ui/useMediaQuery';
import { useTvText } from '../../tvLang';
import { nameSignSize } from './endScreen';
import styles from './EndWinner.module.css';

const SHORT_SCREEN = '(max-height: 800px)';
const TALL_SCREEN = '(min-height: 1000px)';
const RECORD_SIZE = { tall: 340, normal: 270, short: 190 } as const;
const NAME_DELAY_S = 1.3;
const NOTE_SHAPES = ['note', 'beam', 'note', 'disc', 'note', 'beam', 'note', 'disc'] as const;
const NOTE_COLORS = [
  'var(--yellow)',
  'var(--neon-yellow)',
  'var(--pink)',
  'var(--blue)',
  'var(--green)',
  'var(--purple)',
  'var(--yellow)',
  'var(--neon-yellow)',
] as const;
const NOTE_COUNT = 16;
const NOTE_SECONDS = 4.2;

const recordSizeOf = ({ short, tall }: { short: boolean; tall: boolean }): number => {
  if (short) {
    return RECORD_SIZE.short;
  }

  return tall ? RECORD_SIZE.tall : RECORD_SIZE.normal;
};

export const WinnerCard = ({ player, place }: Row): ReactNode => {
  const t = useTvText();
  const short = useMediaQuery(SHORT_SCREEN);
  const tall = useMediaQuery(TALL_SCREEN);
  const recordSize = recordSizeOf({ short, tall });
  const name = player.name.toLocaleUpperCase('pl');
  const { cards, steals, right } = { cards: player.timeline.length, ...player.stats };

  return (
    <div className={styles.winner} data-testid="end-winner" data-place={place}>
      <FloatingNotes
        count={NOTE_COUNT}
        colors={NOTE_COLORS}
        shapes={NOTE_SHAPES}
        seconds={NOTE_SECONDS}
        data-testid="end-notes"
      />
      <Chip tone="yellow" icon="music" className={styles.goldChip}>
        {t.endAwards.gold}
      </Chip>
      <div className={styles.sleeve} style={{ width: recordSize, height: recordSize }}>
        <span className={styles.glow} aria-hidden="true" />
        <LedRecord size={recordSize} tone="gold" player={player} />
      </div>
      <div className={styles.who}>
        <h1 className={styles.name} data-testid="end-winner-name">
          <NeonSign lang={t.lang} tone="gold" text={name} size={nameSignSize(name)} delay={NAME_DELAY_S} />
        </h1>
        <span className={styles.stats}>
          {t.endWins} · <Icon name="card" size={18} />
          {t.endWinnerStats(cards, right, steals)}
        </span>
      </div>
    </div>
  );
};

const MEDAL_CLASS: Record<Medal, string> = { gold: styles.gold!, silver: styles.silver!, bronze: styles.bronze! };

export const RunnerCard = ({ player, place, delay }: Row & { delay: number }): ReactNode => {
  const t = useTvText();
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
        <span className={styles.runnerCards}>
          <Icon name="card" size={16} />
          {t.endCards(player.timeline.length)}
        </span>
      </div>
    </div>
  );
};

const RUNNER_START_S = 0.9;
const RUNNER_STEP_S = 0.25;

export const Runners = ({ rows }: { rows: Row[] }): ReactNode => (
  <div className={styles.runners} style={{ '--count': rows.length } as CSSProperties}>
    {rows.map((row, i) => (
      <RunnerCard key={row.player.id} {...row} delay={RUNNER_START_S + i * RUNNER_STEP_S} />
    ))}
  </div>
);
