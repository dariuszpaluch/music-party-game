import type { ReactNode } from 'react';

import type { AnswerMode } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { secondsLeft, useCountdown, type Running } from '../../shared/useCountdown';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { TimerRing, type TimerTone } from '../../ui/TimerRing';
import type { HostStep } from './HostPlayPanel';
import { STEP_NUMBER } from './HostPlayPanel';
import styles from './TurnClock.module.css';

const t = DICTIONARY.pl;

/** What the big clock counts: the gap pick, the ask step, the title step, the steal window, the thief's pick. */
export type ClockKind = 'pick' | 'ask' | 'title' | 'steal' | 'thief';

const RING_TONES: Record<ClockKind, TimerTone> = {
  pick: 'turn',
  ask: 'title',
  title: 'title',
  steal: 'steal',
  thief: 'steal',
};
const CALL_COLORS: Record<ClockKind, string> = {
  pick: styles.turn,
  ask: styles.title,
  title: styles.title,
  steal: styles.steal,
  thief: styles.steal,
};
/** The call of each clock; the title call follows the answer mode. */
const callOf = (kind: ClockKind, answerMode: AnswerMode): string =>
  kind === 'title' && answerMode === 'voice' ? t.sayingTvCall : CALLS[kind];
const CALLS: Record<ClockKind, string> = {
  pick: t.gapPickTv,
  ask: t.askTvCall,
  title: t.typingTv,
  steal: t.stealTv,
  thief: t.thiefTvCall,
};
/**
 * The clock of the turn: the call in the colour of the phase and the ring. While the thief picks a gap the steal
 * clock stands: a blinking chip says how long it still has.
 * @param props - The kind of clock, the clock, the ring size and, for the thief, the frozen steal window.
 * @returns the clock.
 */
export const TurnClock = ({
  kind,
  clock,
  stealWindow,
  size = 'lg',
  answerMode = 'type',
}: {
  kind: ClockKind;
  clock: Running & { durationMs: number };
  /** The ring: 140 px, or 128 px on a small screen. */
  size?: 'md' | 'lg';
  /** The steal window that waits while the thief picks (kind `thief`). */
  stealWindow?: Running;
  /** The answer mode of the host: the title call says "Mówi" for voice. */
  answerMode?: AnswerMode;
}): ReactNode => {
  const left = useCountdown(clock);
  return (
    <div className={styles.clock} data-testid={`${kind}-countdown`} data-kind={kind} data-frozen={clock.frozen}>
      <div className={styles.text}>
        <span className={`${styles.call} ${CALL_COLORS[kind]}`}>{callOf(kind, answerMode)}</span>
        {kind === 'thief' && stealWindow && (
          <Chip tone="steal" size="sm" icon="pause" className={styles.blink} data-testid="steal-stands">
            {t.stealClockStands(secondsLeft(stealWindow.remainingMs))}
          </Chip>
        )}
      </div>
      <TimerRing className={styles.ring} leftMs={left} totalMs={clock.durationMs} tone={RING_TONES[kind]} size={size} />
    </div>
  );
};

/**
 * The tile of a turn without a phone while the host picks the gap or types the answer: "Krok N z 4", the song that
 * plays and the live clock of the step.
 * @param props - The step and the clock of the step (null without a clock).
 * @returns the tile.
 */
export const HostStepTile = ({
  step,
  clock,
}: {
  step: Exclude<HostStep, 'steal'>;
  clock: (Running & { durationMs: number }) | null;
}): ReactNode => {
  const left = useCountdown(clock);
  const kind = step === 'place' ? 'pick' : 'title';
  return (
    <div className={styles.tile} data-testid={clock ? `${kind}-countdown` : undefined} data-frozen={clock?.frozen}>
      <span className={styles.q} aria-hidden="true">
        ?
      </span>
      <span className={styles.tileText}>
        <b data-testid="host-step">
          {t.hostStep(STEP_NUMBER[step])} · {t.hostStepName[step]}
        </b>
        {t.songPlays}
        {clock && (
          <span className={styles.tileClock}>
            <Icon name="clock" size={16} strokeWidth={2.2} />
            {t.hostClockLine[step]} · <span data-testid={`${kind}-seconds`}>{secondsLeft(left)}</span> s
          </span>
        )}
      </span>
    </div>
  );
};
