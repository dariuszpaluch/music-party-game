import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import type { ClockView, PublicPlayer, StealWindow } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { positionBounds } from '../shared/timeline';
import { useCountdown } from '../shared/useCountdown';
import { Button } from '../ui/Button';
import { ClockRing } from '../ui/ClockRing';
import { Icon } from '../ui/Icon';
import { PositionButton } from '../ui/PositionButton';
import styles from './ThiefSelection.module.css';
import { CardRow } from './Timeline';

const PLAYER_KEY_HEADER = 'X-Player-Key';

const ThiefRing = ({ clock }: { clock: Pick<ClockView, 'remainingMs' | 'frozen' | 'durationMs'> }): ReactNode => (
  <ClockRing size="sm" tone="steal" leftMs={useCountdown(clock)} totalMs={clock.durationMs} data-testid="steal-clock" />
);

export const ThiefSelection = ({
  t,
  playerKey,
  active,
  activeConfirmedSelection,
  steal,
  clock,
  paused,
  position,
  onPosition,
}: {
  t: Dictionary;
  playerKey: string;
  active: PublicPlayer;
  activeConfirmedSelection: number;
  steal: StealWindow;
  clock: ClockView | null;
  paused: boolean;
  /** My Selection, kept by the parent so a pause (which unmounts this screen) does not lose it. */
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

    if (index === activeConfirmedSelection) {
      return (
        <div className={styles.confirmed} data-testid="steal-position-confirmed">
          <Icon name="lock" size={18} strokeWidth={2.2} />
          <span className={styles.rowText}>{t.activeConfirmedSelection(t.positionShort(bounds))}</span>
        </div>
      );
    }

    const isSelection = position === index;

    return (
      <PositionButton
        dir="h"
        state={isSelection ? 'stealing' : 'steal'}
        fill
        aria-label={t.positionLabel(bounds)}
        data-testid={`steal-position-${index}`}
        disabled={sending || paused}
        onClick={() => onPosition(index)}
      >
        {isSelection ? t.positionSelection(bounds) : t.positionHere}
      </PositionButton>
    );
  };

  return (
    <>
      <div className={styles.head} data-testid="steal-ring">
        <div className={styles.text}>
          <h1 className={styles.title}>{t.thiefSelectionTitle}</h1>
          <span className={styles.sub}>{t.thiefSelectionSub(active.name)}</span>
        </div>
        <ThiefRing clock={clock?.name === 'thiefSelection' ? clock : steal} />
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
          {t.confirmSelectionShort}
        </Button>
      </div>
    </>
  );
};
