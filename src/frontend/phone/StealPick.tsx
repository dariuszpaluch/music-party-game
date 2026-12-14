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

/**
 * The lime ring of the thief clock; a component of its own so the countdown re-renders only the ring.
 * @param props - The thief clock, or the steal window when the view has no thief clock.
 * @returns the 52 px ring.
 */
const ThiefRing = ({ clock }: { clock: Pick<ClockView, 'remainingMs' | 'frozen' | 'durationMs'> }): ReactNode => (
  <TimerRing size="sm" tone="steal" leftMs={useCountdown(clock)} totalMs={clock.durationMs} data-testid="steal-clock" />
);

/**
 * My gap pick as the thief (canvas `Phone-Mini-A-spick`): "Kradniesz! Wybierz miejsce" with a lime ring of the thief
 * clock, the timeline of the active player with steal gap rows and the locked gap as a row with a lock, and "Zatwierdź"
 * in the steal tone. A tap on a free gap selects it and "Zatwierdź" sends it. Only a sent pick counts: a gap still
 * selected when the time runs out is not a steal (the token is paid at "Kradnę!").
 * @param props - Texts, my seat token, the active player, the locked gap, the window and the thief clock.
 * @returns the screen.
 */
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
  /** The clock of the turn: `thiefPick` while I choose a gap. */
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
    if (gap === null) listRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only
  }, []);

  /** "Zatwierdź": sends the selected gap. */
  const confirm = (): void => {
    if (gap === null || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    void postAction('/api/player/steal', { gap }, { [TOKEN_HEADER]: token }).then((refused) => {
      setProblem(refused);
      inFlight.current = false;
      setSending(false);
      onGap(null);
    });
  };

  /** What sits at a gap: the locked gap with a lock, or a free gap I may pick. */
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
