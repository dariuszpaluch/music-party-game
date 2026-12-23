import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import type { ClockView, PublicPlayer } from '../../../shared/game';
import type { Dictionary, GameProblem } from '../../shared/i18n';
import { positionBounds } from '../../shared/timeline';
import { useAction } from '../../shared/useAction';
import { Button } from '../../ui/Button';
import { PositionButton } from '../../ui/PositionButton';
import { CardRow } from '../CardRow';
import styles from '../PhoneGame.module.css';
import { sendPlayerAction } from '../playerActions';
import { SelectionRing } from './SelectionRing';

const SelectionHead = ({ t, clock }: { t: Dictionary; clock: ClockView | null }): ReactNode => (
  <div className={styles.selectionHead} data-testid="my-turn">
    <div className={styles.selectionText}>
      <h1 className={styles.selectionTitle}>{t.whereFitsSong}</h1>
      <span className={styles.selectionSub}>{t.selectionSub}</span>
    </div>
    {clock && <SelectionRing clock={clock} />}
  </div>
);

export const SelectionTimeline = ({
  t,
  me,
  playerKey,
  selection,
  clock,
  skip,
}: {
  t: Dictionary;
  me: PublicPlayer;
  playerKey: string;
  selection: number | null;
  clock: ClockView | null;
  skip: { enabled: boolean; onAsk: () => void; problem: ReactNode };
}): ReactNode => {
  const { timeline } = me;
  const [mySelection, setMySelection] = useState(selection);
  const selecting = useRef(0);
  const [selectProblem, setSelectProblem] = useState<GameProblem | null>(null);
  const confirming = useAction();
  const problem = confirming.problem ?? selectProblem;

  useEffect(() => {
    if (!selecting.current) {
      setMySelection(selection);
    }
  }, [selection]);

  const select = (next: number): void => {
    setMySelection(next);
    setSelectProblem(null);
    confirming.clear();
    selecting.current += 1;
    void sendPlayerAction(playerKey, { name: 'select', position: next }).then((refused) => {
      selecting.current -= 1;
      setSelectProblem(refused);
    });
  };

  const confirm = (): void => {
    if (mySelection === null) {
      return;
    }

    setSelectProblem(null);
    void confirming.run(() => sendPlayerAction(playerKey, { name: 'confirm', position: mySelection }));
  };

  const positionButton = (index: number): ReactNode => {
    const bounds = positionBounds(timeline, index);
    const isSelection = mySelection === index;

    return (
      <PositionButton
        dir="h"
        state={isSelection ? 'selection' : 'idle'}
        fill
        aria-label={t.positionLabel(bounds)}
        data-testid={`position-${index}`}
        onClick={() => select(index)}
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
        {problem && (
          <p className={styles.problem} role="alert" data-testid="confirm-selection-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        {skip.problem}
        <div className={styles.confirmRow}>
          <Button variant="ghost" size="md" full data-testid="skip" disabled={!skip.enabled} onClick={skip.onAsk}>
            {t.skip}
          </Button>
          <Button
            variant="primary"
            size="xl"
            full
            data-testid="confirm-selection"
            disabled={mySelection === null || confirming.sending}
            onClick={confirm}
          >
            {t.confirmSelectionShort}
          </Button>
        </div>
      </div>
    </>
  );
};
