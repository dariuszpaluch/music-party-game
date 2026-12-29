import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react';

import type { PublicPlayer } from '../../../../shared/game';
import { positionsOf } from '../../../../shared/positions';
import { positionBounds } from '../../../shared/timeline';
import { PositionButton } from '../../../ui/PositionButton';
import { SongCard } from '../../../ui/SongCard';
import { useTvText } from '../../tvLang';
import timelineStyles from '../TvTimeline.module.css';
import type { HostStep } from './HostPlayPanel';
import styles from './HostTimeline.module.css';
import { MysteryCard } from './MysteryCard';

/**
 * The TV Timeline with the Positions the host clicks for a Phoneless player. `position` is the chosen Position of the
 * Active player: a pressed button, or the "?" card while the host selects for a Thief (`steal`). Each new step scrolls
 * to the row of `position`.
 */
export const HostTimeline = ({
  active,
  step,
  position,
  disabled,
  onSelect,
}: {
  active: PublicPlayer;
  step: HostStep;
  position: number | null;
  disabled: boolean;
  onSelect: (position: number) => void;
}): ReactNode => {
  const t = useTvText();
  const box = useRef<HTMLDivElement>(null);
  const { timeline } = active;
  const positions = positionsOf(timeline);
  const isSteal = step === 'steal';
  const idleState = isSteal ? 'steal' : 'idle';
  const lastCard = timeline.length - 1;

  useLayoutEffect(() => {
    const chosen = box.current?.querySelector<HTMLElement>('[data-chosen="true"]');

    if (box.current && chosen) {
      box.current.scrollTop = chosen.offsetTop;
    }
  }, [step]);

  const buttonAt = (index: number, className?: string): ReactNode => {
    const isChosen = index === position;

    if (!positions.includes(index) || (isSteal && isChosen)) {
      return null;
    }

    return (
      <PositionButton
        className={className}
        state={isChosen ? 'selection' : idleState}
        color={active.color}
        tag={isChosen ? active.name : undefined}
        data-testid={`host-position-${index}`}
        aria-label={t.positionLabel(positionBounds(timeline, index))}
        disabled={disabled}
        onClick={() => onSelect(index)}
      >
        {isChosen ? null : t.positionHere}
      </PositionButton>
    );
  };

  const mysteryAt = (index: number): ReactNode =>
    isSteal &&
    index === position && (
      <div className={styles.place} data-chosen="true">
        <MysteryCard player={active} />
      </div>
    );

  return (
    <div className={`${timelineStyles.sizes} ${styles.timeline}`} ref={box} data-step={step} data-testid="tv-timeline">
      {timeline.map((card, i) => (
        <Fragment key={i}>
          {mysteryAt(i)}
          <div
            className={styles.place}
            data-chosen={!isSteal && (i === position || (i === lastCard && position === timeline.length))}
          >
            {buttonAt(i)}
            <SongCard card={card} className={timelineStyles.card} data-testid="tv-card" data-flip={`card-${i}`} />
            {i === lastCard && buttonAt(timeline.length, styles.lastPosition)}
          </div>
        </Fragment>
      ))}
      {mysteryAt(timeline.length)}
    </div>
  );
};
