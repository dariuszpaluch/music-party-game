import { Fragment, type CSSProperties, type ReactNode } from 'react';

import { STEAL_COST, type PublicPlayer, type StealWindow } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { positionBounds } from '../../shared/timeline';
import { useAction } from '../../shared/useAction';
import { secondsLeft, useCountdown } from '../../shared/useCountdown';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Tokens } from '../../ui/Tokens';
import { sendPlayerAction } from '../playerActions';
import styles from './StealOffer.module.css';

const drainStyle = ({ remainingMs, durationMs, frozen }: StealWindow): CSSProperties =>
  ({
    '--window': `${durationMs}ms`,
    '--spent': `${Math.min(durationMs, Math.max(0, durationMs - remainingMs))}ms`,
    '--play': frozen ? 'paused' : 'running',
  }) as CSSProperties;

const DrainButton = ({
  t,
  steal,
  disabled,
  onClick,
}: {
  t: Dictionary;
  steal: StealWindow;
  disabled: boolean;
  onClick: () => void;
}): ReactNode => {
  const seconds = secondsLeft(useCountdown(steal));

  return (
    <button
      type="button"
      className={styles.button}
      style={drainStyle(steal)}
      aria-label={t.stealButtonLabel(seconds)}
      data-testid="steal-button"
      disabled={disabled}
      onClick={onClick}
    >
      <Fragment key={steal.remainingMs}>
        <span className={styles.drain} aria-hidden="true" />
        <span className={styles.glow} aria-hidden="true" />
      </Fragment>
      <span className={styles.label} aria-hidden="true">
        <span className={styles.word}>{t.stealButton}</span>
        <span className={styles.cost}>
          <Tokens count={STEAL_COST} max={STEAL_COST} size="sm" lang={t.lang} />
          {t.stealCost}
        </span>
      </span>
      <span className={styles.seconds} aria-hidden="true" data-testid="steal-seconds">
        {seconds}
        <span className={styles.unit}>&nbsp;s</span>
      </span>
    </button>
  );
};

export const StealOffer = ({
  t,
  playerKey,
  canSteal,
  active,
  confirmedSelection,
  steal,
}: {
  t: Dictionary;
  playerKey: string;
  canSteal: boolean;
  active: PublicPlayer;
  confirmedSelection: number;
  steal: StealWindow;
}): ReactNode => {
  const { sending, problem, run } = useAction();
  const send = (name: 'claimSteal' | 'pass'): void => void run(() => sendPlayerAction(playerKey, { name }));

  return (
    <div className={styles.offer} data-testid="steal-offer">
      <div className={styles.who} style={{ '--player': active.color } as CSSProperties} data-testid="steal-now-playing">
        <Avatar
          avatar={active.avatar}
          name={active.name}
          color={active.color}
          size={88}
          ring="player"
          ringWidth={4}
          glow
          gapWidth={4}
        />
        <span className={styles.places}>{t.stealPlacesOn(active.name)}</span>
        <span className={styles.range}>{t.positionShort(positionBounds(active.timeline, confirmedSelection))}</span>
        <h1 className={styles.think}>{t.stealThink}</h1>
      </div>
      <div className={styles.under}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="steal-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        {canSteal ? (
          <DrainButton t={t} steal={steal} disabled={sending} onClick={() => send('claimSteal')} />
        ) : (
          <p className={styles.noToken} data-testid="steal-no-token">
            {t.stealNoTokens}
          </p>
        )}
        {canSteal && (
          <Button
            variant="ghost"
            size="lg"
            full
            disabled={sending}
            data-testid="steal-pass"
            onClick={() => send('pass')}
          >
            {t.stealPass}
          </Button>
        )}
      </div>
    </div>
  );
};
