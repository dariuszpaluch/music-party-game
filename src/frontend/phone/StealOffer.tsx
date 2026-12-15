import { useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { STEAL_COST, type PublicPlayer, type StealWindow } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { gapBounds } from '../shared/timeline';
import { secondsLeft, useCountdown } from '../shared/useCountdown';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Tokens } from '../ui/Tokens';
import styles from './StealOffer.module.css';

const TOKEN_HEADER = 'X-Player-Token';

/**
 * "Kradnę!" with the time of the window on it (canvas `Phone-Mini-A-steal`, timer `drain`). The lime layer shrinks from
 * the right and the lit frame fades with the time left, and the seconds count down. Both follow the real window
 * (`useCountdown`: they start from the time left in the view and stand still while it is frozen), not a fixed loop.
 * A component of its own, so the countdown re-renders only the button.
 * @param props - Texts, the window, whether the button is off and the tap.
 * @returns the button.
 */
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
  const left = useCountdown(steal);
  const seconds = secondsLeft(left);
  const share = steal.durationMs > 0 ? Math.min(1, Math.max(0, left / steal.durationMs)) : 0;
  return (
    <button
      type="button"
      className={styles.button}
      style={{ '--share': share } as CSSProperties}
      aria-label={t.stealButtonLabel(seconds)}
      data-testid="steal-button"
      disabled={disabled}
      onClick={onClick}
    >
      <span className={styles.drain} aria-hidden="true" />
      <span className={styles.glow} aria-hidden="true" />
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

/**
 * The steal offer (canvas `Phone-Mini-A-steal`): the active player's avatar with a ring in their colour, "X stawia na"
 * and the gap they locked in, "Myślisz, że źle?" and the big "Kradnę!" button. Without a token the button gives way to
 * a grey line. Under it "Nie kradnę" passes for good.
 * @param props - Texts, my seat token and tokens, the active player, the locked gap and the window.
 * @returns the screen.
 */
export const StealOffer = ({
  t,
  token,
  tokens,
  active,
  lockedGap,
  steal,
}: {
  t: Dictionary;
  token: string;
  tokens: number;
  active: PublicPlayer;
  lockedGap: number;
  steal: StealWindow;
}): ReactNode => {
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);
  /**
   * "Kradnę!" (claim: pays the token and makes me the thief) or "Nie kradnę" (pass: final).
   * @param path - The route.
   */
  const send = (path: string): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    void postAction(path, {}, { [TOKEN_HEADER]: token }).then((refused) => {
      setProblem(refused);
      inFlight.current = false;
      setSending(false);
    });
  };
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
        <span className={styles.range}>{t.gapShort(gapBounds(active.timeline, lockedGap))}</span>
        <h1 className={styles.think}>{t.stealThink}</h1>
      </div>
      <div className={styles.under}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="steal-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        {tokens >= STEAL_COST ? (
          <DrainButton t={t} steal={steal} disabled={sending} onClick={() => send('/api/player/steal/claim')} />
        ) : (
          <p className={styles.noToken} data-testid="steal-no-token">
            {t.stealNoTokens}
          </p>
        )}
        {tokens >= STEAL_COST && (
          <Button
            variant="ghost"
            size="lg"
            full
            disabled={sending}
            data-testid="steal-pass"
            onClick={() => send('/api/player/steal/pass')}
          >
            {t.stealPass}
          </Button>
        )}
      </div>
    </div>
  );
};
