import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer, StealWindow } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { positionBounds } from '../../shared/timeline';
import { useAction } from '../../shared/useAction';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { sendPlayerAction } from '../playerActions';
import { DrainButton } from './DrainButton';
import styles from './StealOffer.module.css';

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
