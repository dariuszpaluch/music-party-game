import type { ReactNode } from 'react';

import type { AnswerMode, ClockView, StealWindow } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { secondsLeft, useCountdown, type Running, type TimedClock } from '../../shared/useCountdown';
import { Chip } from '../../ui/Chip';
import { ClockRing, type ClockTone } from '../../ui/ClockRing';
import { Icon } from '../../ui/Icon';
import { useTvText } from '../tvLang';
import type { HostStep } from './HostPlayPanel';
import styles from './TurnClock.module.css';

export type ClockKind = 'selection' | 'ask' | 'answerStep' | 'steal' | 'thief';

/** Test ids are kebab-case. */
const testIdOf = (kind: ClockKind): string => (kind === 'answerStep' ? 'answer-step' : kind);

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

export const HostStepTile = ({
  step,
  clock,
}: {
  step: Exclude<HostStep, 'steal'>;
  clock: TimedClock | null;
}): ReactNode => {
  const t = useTvText();
  const seconds = useCountdown(clock);
  const kind = step === 'place' ? 'selection' : 'answerStep';

  return (
    <div
      className={styles.tile}
      data-testid={clock ? `${testIdOf(kind)}-countdown` : undefined}
      data-frozen={clock?.frozen}
    >
      <span className={styles.q} aria-hidden="true">
        ?
      </span>
      <span className={styles.tileText}>
        <b data-testid="host-step">{t.hostStepCall[step]}</b>
        {t.songPlays}
        {clock && (
          <span className={styles.tileClock}>
            <Icon name="clock" size={16} strokeWidth={2.2} />
            {t.hostClockLine[step]} · <span data-testid={`${testIdOf(kind)}-seconds`}>{seconds}</span> s
          </span>
        )}
      </span>
    </div>
  );
};

const CLOCK_KINDS: Partial<Record<ClockView['name'], ClockKind>> = {
  answerStep: 'answerStep',
  selection: 'selection',
  ask: 'ask',
};

/** The song part of the Turn: the clock of the step. `hostStep` is set only in a Phoneless player's Turn. */
export const TurnSong = ({
  hostStep,
  clock,
  steal,
  thiefName,
  answerMode,
  size,
}: {
  hostStep: HostStep | undefined;
  clock: ClockView | null;
  steal: StealWindow | null;
  /** The thief of a confirmed Steal. */
  thiefName: string | undefined;
  answerMode: AnswerMode;
  size: 'md' | 'lg';
}): ReactNode => {
  if (hostStep === 'place' || hostStep === 'answerStep') {
    return <HostStepTile step={hostStep} clock={clock && clock.name !== 'thiefSelection' ? clock : null} />;
  }

  if (clock?.name === 'thiefSelection' && steal) {
    return <TurnClock kind="thief" clock={clock} stealWindow={steal} size={size} />;
  }

  if (steal) {
    return <TurnClock kind="steal" clock={steal} size={size} thiefName={thiefName} />;
  }

  const kind = clock && CLOCK_KINDS[clock.name];

  return clock && kind && <TurnClock kind={kind} clock={clock} size={size} answerMode={answerMode} />;
};
