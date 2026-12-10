import { Fragment, useRef, useState, type ReactNode } from 'react';

import { STEAL_COST, type ClockView, type PublicCard, type PublicPlayer, type StealWindow } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { PlayerAvatar } from '../shared/PlayerAvatar';
import { postAction } from '../shared/postAction';
import { gapBounds, yearColor } from '../shared/timeline';
import { secondsLeft, useCountdown, type Running } from '../shared/useCountdown';
import styles from './Steal.module.css';

const TOKEN_HEADER = 'X-Player-Token';
const RING_SIZE = 64;
const RING_STROKE = 6;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * The countdown ring with the seconds in it.
 * @param props - The clock to show (the steal window, or the clock of the thief).
 * @returns the ring.
 */
export const Ring = ({ steal }: { steal: Running & { durationMs: number } }): ReactNode => {
  const left = useCountdown(steal);
  return (
    <div className={styles.ring} data-testid="steal-ring">
      <svg width={RING_SIZE} height={RING_SIZE} viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r={RING_RADIUS} className={styles.track} strokeWidth={RING_STROKE} />
        <circle
          cx="32"
          cy="32"
          r={RING_RADIUS}
          className={styles.arc}
          strokeWidth={RING_STROKE}
          strokeDasharray={RING_LENGTH}
          strokeDashoffset={RING_LENGTH * (1 - Math.min(1, left / steal.durationMs))}
          transform="rotate(-90 32 32)"
        />
      </svg>
      <span className={styles.seconds} data-testid="steal-seconds">
        {secondsLeft(left)}
      </span>
    </div>
  );
};

/**
 * What the active player sees while the others may steal.
 * @param props - Texts and the steal window.
 * @returns the banner.
 */
export const StealOthersBanner = ({ t, steal }: { t: Dictionary; steal: StealWindow }): ReactNode => {
  const left = useCountdown(steal);
  return (
    <div className={styles.banner} data-testid="steal-others">
      <Ring steal={steal} />
      <div className={styles.bannerText}>
        <h1 className={styles.bannerTitle}>{t.stealOthers(secondsLeft(left))}</h1>
        <span className={styles.lead}>{t.stealOthersLead}</span>
      </div>
    </div>
  );
};

/**
 * One year card of the active player's timeline, as a row.
 * @param props - The card.
 */
const CardRow = ({ card }: { card: PublicCard }): ReactNode => (
  <div className={styles.card} style={{ background: yearColor(card.year) }}>
    <span className={styles.year}>{card.year}</span>
    <span className={styles.song}>
      {card.title} <span className={styles.artist}>· {card.artist}</span>
    </span>
  </div>
);

type StealProps = {
  t: Dictionary;
  token: string;
  me: PublicPlayer;
  /** Everyone at the table (names of the other challengers). */
  players: PublicPlayer[];
  /** The player whose answer is locked in. */
  active: PublicPlayer;
  /** The gap the active player locked in. */
  lockedGap: number;
  steal: StealWindow;
  /** The clock of the turn: `thiefPick` while the thief chooses a gap. */
  clock: ClockView | null;
  paused: boolean;
};

/**
 * What another player sees during the steal window (docs/mockups/Phone-Steal.dc.html): the pink "Kradnę!" button.
 * A tap stops the clock and makes me the thief (the token is paid): I get the active player's timeline with a
 * countdown, a tap on a free gap asks "Tak / Nie" and "Tak" sends the pick. The others see who steals.
 * @param props - Texts, my seat, the active player, the locked gap, the window, the clock and whether the game is paused.
 * @returns the steal screen.
 */
export const StealChallenger = ({
  t,
  token,
  me,
  players,
  active,
  lockedGap,
  steal,
  clock,
  paused,
}: StealProps): ReactNode => {
  const left = useCountdown(steal);
  const [gap, setGap] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);
  const mine = steal.picks.find((pick) => pick.playerId === me.id);
  const { thief } = steal;
  const picking = thief?.playerId === me.id && thief.picking;
  const timedOut = thief?.playerId === me.id && !thief.picking && !mine;
  const thiefName = players.find(({ id }) => id === thief?.playerId)?.name ?? '';
  const canSteal = !thief && me.tokens >= STEAL_COST && !paused;
  const { timeline } = active;

  /** Sends a request once at a time; a refusal shows its text. */
  const send = (path: string, body: object): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    void postAction(path, body, { [TOKEN_HEADER]: token }).then((refused) => {
      setProblem(refused);
      inFlight.current = false;
      setSending(false);
      setGap(null);
    });
  };
  const claim = (): void => send('/api/player/steal/claim', {});
  const confirm = (): void => {
    if (gap !== null) send('/api/player/steal', { gap });
  };

  const gapRow = (index: number): ReactNode => {
    const pick = steal.picks.find((other) => other.gap === index);
    const stealer = players.find(({ id }) => id === pick?.playerId);
    const bounds = gapBounds(timeline, index);
    if (index === lockedGap) {
      return (
        <div className={styles.taken} data-testid="steal-gap-locked">
          <PlayerAvatar avatar={active.avatar} className={styles.takenAvatar} />
          {t.stealTakenBy(active.name)}
        </div>
      );
    }
    if (stealer) {
      return (
        <div className={styles.taken} data-testid="steal-gap-taken">
          <PlayerAvatar avatar={stealer.avatar} className={styles.takenAvatar} />
          {t.stealTakenBy(stealer.name)}
        </div>
      );
    }
    const picked = gap === index;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={picked}
        aria-label={t.gapLabel(bounds)}
        className={picked ? styles.gapPicked : styles.gap}
        data-testid={`steal-gap-${index}`}
        disabled={sending || paused}
        onClick={() => setGap(index)}
      >
        {picked ? (
          t.stealMine(t.gapShort(bounds))
        ) : (
          <>
            <span className={styles.line} />
            <Icon name="plus" size={16} strokeWidth={2.5} />
            <span className={styles.line} />
          </>
        )}
      </button>
    );
  };

  return (
    <div className={styles.challenger} data-testid="steal-challenger">
      <div className={styles.banner}>
        <Ring steal={picking && clock?.name === 'thiefPick' ? clock : steal} />
        <div className={styles.bannerText}>
          <h1 className={styles.bannerTitle}>
            {picking
              ? t.stealPickTitle
              : thief && !mine && !timedOut
                ? t.stealThiefName(thiefName)
                : t.stealLockedTitle}
          </h1>
          <span className={styles.lead}>{picking ? t.stealPickLead(active.name) : t.stealLockedLead(active.name)}</span>
        </div>
      </div>

      {mine && (
        <div className={styles.done} data-testid="steal-done">
          <Icon name="check" size={20} strokeWidth={3} />
          <div className={styles.bannerText}>
            <span className={styles.doneTitle}>{t.stealDone(t.gapShort(gapBounds(timeline, mine.gap)))}</span>
            <span className={styles.lead}>{t.stealDoneLead}</span>
          </div>
        </div>
      )}

      {timedOut && (
        <p className={styles.problem} role="status" data-testid="steal-timeout">
          {t.stealTimeout}
        </p>
      )}

      {picking && (
        <>
          <div role="radiogroup" aria-label={t.stealGroup(active.name)} className={styles.timeline}>
            {timeline.map((card, i) => (
              <Fragment key={i}>
                {gapRow(i)}
                <CardRow card={card} />
              </Fragment>
            ))}
            {gapRow(timeline.length)}
          </div>
          {gap !== null && (
            <div className={styles.ask} role="alertdialog" aria-label={t.stealAsk} data-testid="steal-ask">
              <p className={styles.askText}>{t.stealAsk}</p>
              <div className={styles.askButtons}>
                <button
                  type="button"
                  className={styles.yes}
                  data-testid="steal-yes"
                  disabled={sending}
                  onClick={confirm}
                >
                  {t.confirmYes}
                </button>
                <button
                  type="button"
                  className={styles.no}
                  data-testid="steal-no"
                  disabled={sending}
                  onClick={() => setGap(null)}
                >
                  {t.spendNo}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {problem && (
        <p className={styles.problem} role="alert" data-testid="steal-problem">
          {t.gameErrors[problem]}
        </p>
      )}

      <div className={styles.bottom}>
        {!thief && me.tokens < STEAL_COST && <span className={styles.hint}>{t.stealNoTokens}</span>}
        {picking && <span className={styles.hint}>{t.stealHint}</span>}
        {!picking && !mine && !timedOut && (
          <button
            type="button"
            className={styles.steal}
            data-testid="steal-button"
            disabled={!canSteal || sending}
            onClick={claim}
          >
            {t.stealButton}
            <span className={styles.stealCost}>
              · {t.stealCost} · {t.stealSeconds(secondsLeft(left))}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
