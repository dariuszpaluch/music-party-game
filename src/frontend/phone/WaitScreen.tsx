import type { CSSProperties, ReactNode } from 'react';

import type { ClockView, PublicPlayer, TurnView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { useCountdown } from '../shared/useCountdown';
import { Avatar } from '../ui/Avatar';
import { TimerRing } from '../ui/TimerRing';
import { InfoScreen } from './InfoScreen';
import styles from './WaitScreen.module.css';

/**
 * The 128 px ring of the active player's clock; a component of its own so the countdown re-renders only the ring.
 * @param props - The clock and the ring colour (a CSS colour).
 * @returns the ring.
 */
const Ring = ({ clock, color }: { clock: ClockView; color: string }): ReactNode => (
  <TimerRing
    size="md"
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    // The ring has no tone for "someone else's clock": its colour variable takes the neutral or the player's colour
    style={{ '--tone': color } as CSSProperties}
  />
);

/**
 * Another player's turn while they pick a gap, think whether they know the title or give it (canvas `Phone-Mini-A-wait`): their big avatar with a
 * ring and glow in their colour, "Teraz gra Kasia", what they do now and their clock.
 * @param props - Texts, the turn and the active player.
 * @returns the screen.
 */
export const WaitScreen = ({ t, turn, active }: { t: Dictionary; turn: TurnView; active: PublicPlayer }): ReactNode => {
  const titleStep = turn.pickedGap !== null;
  return (
    <InfoScreen
      data-testid="their-turn"
      art={
        <Avatar
          avatar={active.avatar}
          name={active.name}
          color={active.color}
          size={112}
          ring="player"
          ringWidth={4}
          glow
          gapWidth={4}
        />
      }
      title={t.theirTurn(active.name)}
      sub={turn.ask === 'open' ? t.waitAsking : titleStep ? t.theirTurnTyping : t.waitPicking}
    >
      {turn.clock && (
        <div className={styles.clock} data-testid="watch-clock" data-frozen={turn.clock.frozen}>
          <Ring clock={turn.clock} color={titleStep ? active.color : 'var(--text-2)'} />
          <span className={styles.label}>{t.waitClock(active.name)}</span>
        </div>
      )}
    </InfoScreen>
  );
};
