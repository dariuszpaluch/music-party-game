import type { ReactNode } from 'react';

import { DICTIONARY } from '../../shared/i18n';
import { secondsLeft, useCountdown, type Running } from '../../shared/useCountdown';
import { Chip, type ChipTone } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { TimerRing, type TimerTone } from '../../ui/TimerRing';
import type { HostStep } from './HostPlayPanel';
import { STEP_NUMBER } from './HostPlayPanel';
import styles from './TurnClock.module.css';
import { pillStatesOf, type PillState } from './turnProgress';

const t = DICTIONARY.pl;

/** What the big clock counts: the gap pick, the title step, the steal window, the thief's pick. */
export type ClockKind = 'pick' | 'title' | 'steal' | 'thief';

const RING_TONES: Record<ClockKind, TimerTone> = { pick: 'turn', title: 'title', steal: 'steal', thief: 'steal' };
const CALL_COLORS: Record<ClockKind, string> = {
  pick: styles.turn,
  title: styles.title,
  steal: styles.steal,
  thief: styles.steal,
};
const CALLS: Record<ClockKind, string> = {
  pick: t.gapPickTv,
  title: t.typingTv,
  steal: t.stealTv,
  thief: t.thiefTvCall,
};
/** The pill that runs shows the colour of its phase: yellow for the gap, blue for the title. */
const ACTIVE_TONES: ChipTone[] = ['yellow', 'blue', 'steal'];
const PILL_TONES: Record<PillState, (index: number) => ChipTone> = {
  done: () => 'teal',
  active: (index) => ACTIVE_TONES[index] ?? 'neutral',
  waiting: () => 'neutral',
};

/**
 * The three progress pills of the turn: the gap, the title and artist, the confirmation. A step that is done has a
 * tick, the one that runs shows the colour of its phase, the rest wait.
 * @param props - The index of the running step (see `turnProgressOf`).
 * @returns the list of pills.
 */
export const TurnPills = ({ progress }: { progress: number }): ReactNode => (
  <ol className={styles.pills} aria-label={t.turnProgress} data-testid="turn-pills">
    {pillStatesOf(progress).map((state, i) => (
      <li key={t.turnSteps[i]} data-state={state} aria-current={state === 'active' ? 'step' : undefined}>
        <Chip size="sm" tone={PILL_TONES[state](i)} icon={state === 'done' ? 'check' : undefined}>
          {state === 'done' ? t.turnSteps[i] : `${i + 1} · ${t.turnSteps[i]}`}
        </Chip>
      </li>
    ))}
  </ol>
);

/**
 * The clock of the turn: the call in the colour of the phase, the progress pills and the ring. The steal phase has no
 * pills: they would show the steps of the player who already finished. While the thief picks a gap the steal clock
 * stands: a blinking chip says how long it still has.
 * @param props - The kind of clock, the clock, the running step, the ring size and, for the thief, the frozen steal
 * window.
 * @returns the clock.
 */
export const TurnClock = ({
  kind,
  clock,
  progress,
  stealWindow,
  size = 'lg',
}: {
  kind: ClockKind;
  clock: Running & { durationMs: number };
  progress: number;
  /** The ring: 140 px, or 128 px on a small screen. */
  size?: 'md' | 'lg';
  /** The steal window that waits while the thief picks (kind `thief`). */
  stealWindow?: Running;
}): ReactNode => {
  const left = useCountdown(clock);
  return (
    <div className={styles.clock} data-testid={`${kind}-countdown`} data-kind={kind} data-frozen={clock.frozen}>
      <div className={styles.text}>
        <span className={`${styles.call} ${CALL_COLORS[kind]}`}>{CALLS[kind]}</span>
        {(kind === 'pick' || kind === 'title') && <TurnPills progress={progress} />}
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
