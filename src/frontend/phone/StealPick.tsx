import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import type { ClockView, PublicPlayer, StealWindow } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { gapBounds } from '../shared/timeline';
import { useCountdown } from '../shared/useCountdown';
import { Button } from '../ui/Button';
import { GapSlot } from '../ui/GapSlot';
import { Icon } from '../ui/Icon';
import { TimerRing } from '../ui/TimerRing';
import styles from './StealPick.module.css';
import { CardRow } from './Timeline';

const TOKEN_HEADER = 'X-Player-Token';

/** The lime ring of the thief clock; a component of its own so the countdown re-renders only the ring. */
const ThiefRing = ({ clock }: { clock: Pick<ClockView, 'remainingMs' | 'frozen' | 'durationMs'> }): ReactNode => (
  <TimerRing size="sm" tone="steal" leftMs={useCountdown(clock)} totalMs={clock.durationMs} data-testid="steal-clock" />
);

/** Only a sent pick counts: a gap still selected when the time runs out is not a steal (the token is paid at "Kradnę!"). */
export const StealPick = ({
  t,
  token,
  active,
  lockedGap,
  steal,
  clock,
  paused,
  gap,
  onGap,
}: {
  t: Dictionary;
  token: string;
  active: PublicPlayer;
  lockedGap: number;
  steal: StealWindow;
  clock: ClockView | null;
  paused: boolean;
  /** The gap I selected, kept by the parent so a pause (which unmounts this screen) does not lose it. */
  gap: number | null;
  onGap: (gap: number | null) => void;
}): ReactNode => {
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const { timeline } = active;
  // "Kradnę!" removed the button that had the focus: move it to the first free gap
  // Not after a pause: the thief may have picked already, and focus must not jump away from it
  useEffect(() => {
    if (gap === null) {
      listRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only
  }, []);

  const confirm = (): void => {
    if (gap === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSending(true);
    void postAction('/api/player/steal', { gap }, { [TOKEN_HEADER]: token }).then((refused) => {
      setProblem(refused);
      inFlight.current = false;
      setSending(false);
      onGap(null);
    });
  };

  const gapRow = (index: number): ReactNode => {
    const bounds = gapBounds(timeline, index);

    if (index === lockedGap) {
      return (
        <div className={styles.locked} data-testid="steal-gap-locked">
          <Icon name="lock" size={18} strokeWidth={2.2} />
          <span className={styles.rowText}>{t.stealLockedGap(t.gapShort(bounds))}</span>
        </div>
      );
    }

    const picked = gap === index;

    return (
      <GapSlot
        dir="h"
        state={picked ? 'stealing' : 'steal'}
        fill
        aria-label={t.gapLabel(bounds)}
        data-testid={`steal-gap-${index}`}
        disabled={sending || paused}
        onClick={() => onGap(index)}
      >
        {picked ? t.gapPicked(bounds) : t.gapHere}
      </GapSlot>
    );
  };

  return (
    <>
      <div className={styles.head} data-testid="steal-ring">
        <div className={styles.text}>
          <h1 className={styles.title}>{t.stealPickTitle}</h1>
          <span className={styles.sub}>{t.stealPickSub(active.name)}</span>
        </div>
        <ThiefRing clock={clock?.name === 'thiefPick' ? clock : steal} />
      </div>
      <div role="group" ref={listRef} aria-label={t.stealGroup(active.name)} className={styles.list}>
        {timeline.map((card, i) => (
          // The list only grows by one card per turn; the index is a stable enough key
          <Fragment key={i}>
            {gapRow(i)}
            <CardRow card={card} />
          </Fragment>
        ))}
        {gapRow(timeline.length)}
      </div>
      <div className={styles.actions}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="steal-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        <Button
          variant="steal"
          size="xl"
          icon="check"
          full
          data-testid="steal-confirm"
          disabled={gap === null || sending || paused}
          onClick={confirm}
        >
          {t.confirmGapShort}
        </Button>
      </div>
    </>
  );
};
