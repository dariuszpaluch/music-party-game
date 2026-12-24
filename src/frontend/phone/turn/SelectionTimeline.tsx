import { Fragment, type ReactNode } from 'react';

import { SKIP_COST, type ClockView, type PlayingPlayerView } from '../../../shared/game';
import { positionsOf } from '../../../shared/positions';
import type { Dictionary } from '../../shared/i18n';
import { positionBounds } from '../../shared/timeline';
import { Button } from '../../ui/Button';
import { ClockRing } from '../../ui/ClockRing';
import { PositionButton } from '../../ui/PositionButton';
import { Tokens } from '../../ui/Tokens';
import { CardRow } from '../CardRow';
import styles from '../PhoneGame.module.css';
import { TURN_MOVES, useSelection } from '../useSelection';

const SelectionHead = ({ t, clock }: { t: Dictionary; clock: ClockView | null }): ReactNode => (
  <div className={styles.selectionHead} data-testid="my-turn">
    <div className={styles.selectionText}>
      <h1 className={styles.selectionTitle}>{t.whereFitsSong}</h1>
      <span className={styles.selectionSub}>{t.selectionSub}</span>
    </div>
    {clock && <ClockRing size="sm" clock={clock} data-testid="selection-clock" data-frozen={clock.frozen} />}
  </div>
);

export const SelectionTimeline = ({
  t,
  view,
  clock,
  skip,
}: {
  t: Dictionary;
  view: PlayingPlayerView;
  clock: ClockView | null;
  skip: { enabled: boolean; onAsk: () => void; problem: ReactNode };
}): ReactNode => {
  const { timeline } = view.me;
  const positions = positionsOf(timeline);
  const selection = useSelection(view, TURN_MOVES);

  const positionButton = (index: number): ReactNode => {
    if (!positions.includes(index)) {
      return null;
    }

    const bounds = positionBounds(timeline, index);
    const isSelection = selection.position === index;

    return (
      <PositionButton
        dir="h"
        state={isSelection ? 'selection' : 'idle'}
        fill
        aria-label={t.positionLabel(bounds)}
        data-testid={`position-${index}`}
        disabled={selection.isConfirming}
        onClick={() => selection.select(index)}
      >
        {isSelection ? t.positionSelection(bounds) : t.positionHere}
      </PositionButton>
    );
  };

  return (
    <>
      <SelectionHead t={t} clock={clock} />
      <div role="group" aria-label={t.selectionGroup} className={styles.timeline} data-testid="selection-timeline">
        {timeline.map((card, i) => (
          <Fragment key={i}>
            {positionButton(i)}
            <CardRow card={card} />
          </Fragment>
        ))}
        {positionButton(timeline.length)}
      </div>
      <div className={styles.actions}>
        {selection.problem && (
          <p className={styles.problem} role="alert" data-testid="confirm-selection-problem">
            {t.gameErrors[selection.problem]}
          </p>
        )}
        {skip.problem}
        <div className={styles.confirmRow}>
          <Button
            variant="secondary"
            size="xl"
            full
            className={styles.skip}
            aria-label={t.skipButtonLabel}
            data-testid="skip"
            disabled={!skip.enabled}
            onClick={skip.onAsk}
          >
            <span className={styles.skipText}>
              {t.skip}
              <Tokens count={SKIP_COST} max={SKIP_COST} size="md" lang={t.lang} />
            </span>
          </Button>
          <Button
            variant="primary"
            size="xl"
            full
            data-testid="confirm-selection"
            disabled={selection.position === null || selection.isConfirming}
            onClick={selection.confirm}
          >
            {t.confirmSelectionShort}
          </Button>
        </div>
      </div>
    </>
  );
};
