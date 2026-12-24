import { Fragment, useEffect, useRef, type ReactNode } from 'react';

import type { ClockView, PublicPlayer, StealWindow } from '../../shared/game';
import { positionsOf } from '../../shared/positions';
import type { Dictionary } from '../shared/i18n';
import { positionBounds } from '../shared/timeline';
import { Button } from '../ui/Button';
import { ClockRing } from '../ui/ClockRing';
import { Icon } from '../ui/Icon';
import { PositionButton } from '../ui/PositionButton';
import type { GameView } from './gameScreen';
import styles from './ThiefSelection.module.css';
import { CardRow } from './Timeline';
import { STEAL_MOVES, useSelection } from './useSelection';

export const ThiefSelection = ({
  t,
  view,
  playerKey,
  active,
  activeConfirmedSelection,
  steal,
  clock,
}: {
  t: Dictionary;
  view: GameView;
  playerKey: string;
  active: PublicPlayer;
  activeConfirmedSelection: number;
  steal: StealWindow;
  clock: ClockView | null;
}): ReactNode => {
  const { position, problem, isConfirming, select, confirm } = useSelection(view, playerKey, STEAL_MOVES);
  const listRef = useRef<HTMLDivElement>(null);
  const { timeline } = active;
  const positions = positionsOf(timeline);
  useEffect(() => {
    if (position === null) {
      listRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only
  }, []);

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

    if (!positions.includes(index)) {
      return null;
    }

    const isSelection = position === index;

    return (
      <PositionButton
        dir="h"
        state={isSelection ? 'stealing' : 'steal'}
        fill
        aria-label={t.positionLabel(bounds)}
        data-testid={`steal-position-${index}`}
        disabled={isConfirming}
        onClick={() => select(index)}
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
        <ClockRing
          size="sm"
          tone="steal"
          clock={clock?.name === 'thiefSelection' ? clock : steal}
          data-testid="steal-clock"
        />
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
          disabled={position === null || isConfirming}
          onClick={confirm}
        >
          {t.confirmSelectionShort}
        </Button>
      </div>
    </>
  );
};
