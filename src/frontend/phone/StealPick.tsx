import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import type { ClockView, PublicPlayer, StealWindow } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { positionBounds } from '../shared/timeline';
import { useCountdown } from '../shared/useCountdown';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { PositionButton } from '../ui/PositionButton';
import { TimerRing } from '../ui/TimerRing';
import styles from './StealPick.module.css';
import { CardRow } from './Timeline';

const PLAYER_KEY_HEADER = 'X-Player-Key';

const ThiefRing = ({ clock }: { clock: Pick<ClockView, 'remainingMs' | 'frozen' | 'durationMs'> }): ReactNode => (
  <TimerRing size="sm" tone="steal" leftMs={useCountdown(clock)} totalMs={clock.durationMs} data-testid="steal-clock" />
);

export const StealPick = ({
  t,
  playerKey,
  active,
  lockedGap,
  steal,
  clock,
  paused,
  position,
  onPosition,
}: {
  t: Dictionary;
  playerKey: string;
  active: PublicPlayer;
  lockedGap: number;
  steal: StealWindow;
  clock: ClockView | null;
  paused: boolean;
  /** The position I selected, kept by the parent so a pause (which unmounts this screen) does not lose it. */
  position: number | null;
  onPosition: (position: number | null) => void;
}): ReactNode => {
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const inFlight = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const { timeline } = active;
  useEffect(() => {
    if (position === null) {
      listRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only
  }, []);

  const confirm = (): void => {
    if (position === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSending(true);
    void postAction('/api/player/steal', { position }, { [PLAYER_KEY_HEADER]: playerKey }).then((refused) => {
      setProblem(refused);
      inFlight.current = false;
      setSending(false);
      onPosition(null);
    });
  };

  const positionRow = (index: number): ReactNode => {
    const bounds = positionBounds(timeline, index);

    if (index === lockedGap) {
      return (
        <div className={styles.locked} data-testid="steal-gap-locked">
          <Icon name="lock" size={18} strokeWidth={2.2} />
          <span className={styles.rowText}>{t.stealLockedGap(t.positionShort(bounds))}</span>
        </div>
      );
    }

    const picked = position === index;

    return (
      <PositionButton
        dir="h"
        state={picked ? 'stealing' : 'steal'}
        fill
        aria-label={t.positionLabel(bounds)}
        data-testid={`steal-position-${index}`}
        disabled={sending || paused}
        onClick={() => onPosition(index)}
      >
        {picked ? t.positionPicked(bounds) : t.positionHere}
      </PositionButton>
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
          <Fragment key={i}>
            {positionRow(i)}
            <CardRow card={card} />
          </Fragment>
        ))}
        {positionRow(timeline.length)}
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
          disabled={position === null || sending || paused}
          onClick={confirm}
        >
          {t.confirmGapShort}
        </Button>
      </div>
    </>
  );
};
