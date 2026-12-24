import type { ReactNode } from 'react';

import type { AnswerMode } from '../../../../shared/game';
import type { Dictionary } from '../../../shared/i18n';
import { secondsLeft, type Running, type TimedClock } from '../../../shared/useCountdown';
import { Chip } from '../../../ui/Chip';
import { ClockRing, type ClockTone } from '../../../ui/ClockRing';
import { useTvText } from '../../tvLang';
import styles from './TurnClock.module.css';

export type ClockKind = 'selection' | 'ask' | 'answerStep' | 'steal' | 'thief';

/** Test ids are kebab-case. */
export const testIdOf = (kind: ClockKind): string => (kind === 'answerStep' ? 'answer-step' : kind);

const RING_TONES: Record<ClockKind, ClockTone> = {
  selection: 'turn',
  ask: 'title',
  answerStep: 'title',
  steal: 'steal',
  thief: 'steal',
};
const CALL_COLORS: Record<ClockKind, string> = {
  selection: styles.turn,
  ask: styles.title,
  answerStep: styles.title,
  steal: styles.steal,
  thief: styles.steal,
};

const callOf = (t: Dictionary, kind: ClockKind, answerMode: AnswerMode): string => {
  const calls: Record<ClockKind, string> = {
    selection: t.selectionTv,
    ask: t.askTvCall,
    answerStep: t.typingTv,
    steal: t.stealTv,
    thief: t.thiefTvCall,
  };

  return kind === 'answerStep' && answerMode === 'voice' ? t.sayingTvCall : calls[kind];
};

export const TurnClock = ({
  kind,
  clock,
  stealWindow,
  size = 'lg',
  answerMode = 'type',
  thiefName,
}: {
  kind: ClockKind;
  clock: TimedClock;
  size?: 'md' | 'lg';
  stealWindow?: Running;
  answerMode?: AnswerMode;
  /** The thief of a confirmed Steal. */
  thiefName?: string;
}): ReactNode => {
  const t = useTvText();

  return (
    <div
      className={styles.clock}
      data-testid={`${testIdOf(kind)}-countdown`}
      data-kind={kind}
      data-frozen={clock.frozen}
    >
      <div className={styles.text}>
        <span className={[styles.call, CALL_COLORS[kind], thiefName && styles.withName].filter(Boolean).join(' ')}>
          {thiefName === undefined ? callOf(t, kind, answerMode) : t.stealingName(thiefName)}
        </span>
        {kind === 'thief' && stealWindow && (
          <Chip tone="steal" size="sm" icon="pause" className={styles.blink} data-testid="steal-stands">
            {t.stealClockStands(secondsLeft(stealWindow.remainingMs))}
          </Chip>
        )}
      </div>
      <ClockRing className={styles.ring} clock={clock} tone={RING_TONES[kind]} size={size} />
    </div>
  );
};
