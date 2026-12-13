import type { CSSProperties, ReactNode } from 'react';

import type { PublicCard, PublicPlayer, RevealView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { rightGapBounds } from '../shared/reveal';
import { gapBounds } from '../shared/timeline';
import { Avatar } from '../ui/Avatar';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { NeonSign } from '../ui/NeonSign';
import { YearFill } from '../ui/SongCard';
import { PhoneWatch } from './PhoneWatch';
import styles from './WatchReveal.module.css';

/** Font size of the PUDŁO and TRAFIONE! signs: the longest word fits next to the 56 px avatar at 320 px. */
const SIGN_SIZE = 28;

/**
 * The revealed card as a big row (canvas `Phone-Watch`, stage `reveal`).
 * @param props - The card and whether it has the lime outline (my steal won).
 * @returns the row.
 */
const BigCard = ({ card, lime }: { card: PublicCard; lime: boolean }): ReactNode => (
  <div className={lime ? `${styles.card} ${styles.cardLime}` : styles.card} data-testid="phone-card">
    <YearFill year={card.year} radius={14} className={styles.yearFill} />
    <span className={styles.year}>{card.year}</span>
    <span className={styles.song}>
      <span className={styles.title}>{card.title}</span>
      <span className={styles.artist}>{card.artist}</span>
    </span>
  </div>
);

type WatchRevealArgs = {
  t: Dictionary;
  me: PublicPlayer;
  /** Everyone at the table (the thief of the steal). */
  players: PublicPlayer[];
  /** The player whose turn it was. */
  active: PublicPlayer;
  /** The gap the active player locked in, or null when the turn ended without one. */
  lockedGap: number | null;
  reveal: RevealView;
};

/** The parts of the reveal stage that `PhoneWatch` puts in its frame. */
export type WatchRevealParts = {
  body: ReactNode;
  panel: ReactNode;
  win: boolean;
};

/**
 * Body and panel of the reveal stage (canvas `Phone-Watch`, stage `reveal`): the active player's result, the card and
 * what the steals did to me. My steal that won puts the lime panel above the dock and the win outline on the dock. The
 * answer of the active player is not shown here.
 * @param args - Texts, my seat, the players and the reveal.
 * @returns the body, the panel and the win flag of the dock.
 */
export const watchRevealParts = ({ t, me, players, active, lockedGap, reveal }: WatchRevealArgs): WatchRevealParts => {
  const { outcome, card } = reveal;
  const right = outcome === 'right';
  const wrong = outcome === 'wrong';
  const mySteal = reveal.steals.some(({ playerId }) => playerId === me.id);
  const won = reveal.stolenBy === me.id;
  const thief = players.find(({ id }) => id === reveal.stolenBy);

  // After a hit the card is already on the active timeline: the gap is the place between its neighbours
  const without = active.timeline.filter(
    (c) => !(c.year === card.year && c.title === card.title && c.artist === card.artist),
  );
  const rightGap = t.gapShort(rightGapBounds(without, card.year));
  const lockedBounds = gapBounds(active.timeline, lockedGap ?? 0);

  const sign = right || wrong;
  const ring = right ? 'teal' : wrong ? 'red' : undefined;
  const line = right ? t.revealHitLine(active.name, rightGap) : t.revealMissLine(active.name, t.gapShort(lockedBounds));

  const result = (
    <div
      className={styles.result}
      style={{ '--player': active.color } as CSSProperties}
      data-testid="phone-result"
      data-outcome={outcome}
    >
      <Avatar avatar={active.avatar} name={active.name} color={active.color} size={56} ring={ring} />
      <div className={styles.resultText}>
        {sign ? (
          <>
            <h1 className={styles.sign}>
              <NeonSign
                tone={right ? 'hit' : 'miss'}
                word={right ? 'hit' : 'miss'}
                mode={right ? 'normal' : 'faulty'}
                lang={t.lang}
                size={SIGN_SIZE}
              />
            </h1>
            <span className={styles.lead}>{line}</span>
          </>
        ) : (
          <>
            <h1 className={styles.heading}>{t.theirResult(active.name, t.outcome[outcome])}</h1>
            <span className={styles.lead}>{t.waitNext}</span>
          </>
        )}
      </div>
    </div>
  );

  const stealLine = thief && !won && !mySteal && (
    <p className={styles.thiefLine} data-testid="phone-steal-result" data-won="false">
      <Icon name="arrow-right-left" size={18} />
      {t.stealCardGoesTo(thief.name)}
    </p>
  );

  /** My steal above the dock: the lime win, or the neutral loss (the canvas has no loss screen; the text stays as before). */
  const panel = won ? (
    <div className={styles.win} data-testid="phone-steal-result" data-won="true">
      <span className={styles.winCheck}>
        <Icon name="check" size={24} strokeWidth={2.8} />
      </span>
      <div className={styles.winText}>
        <span className={styles.winTitle}>{t.stealWon}</span>
        <span className={styles.winLead}>{t.stealWonLead}</span>
      </div>
      <span className={styles.winChip}>
        <Chip tone="steal" solid>
          {t.revealPlusCard}
        </Chip>
      </span>
    </div>
  ) : (
    mySteal && (
      <div className={styles.lost} data-testid="phone-steal-result" data-won="false">
        <Icon name="x" size={22} strokeWidth={2.5} />
        <div className={styles.winText}>
          <span className={styles.lostTitle}>{t.stealLost}</span>
          <span className={styles.lostLead}>{t.stealLostLead}</span>
        </div>
      </div>
    )
  );

  return {
    win: won,
    panel,
    body: (
      <div className={styles.body} data-testid="watch-reveal">
        {result}
        <div className={styles.cardBlock}>
          {wrong && <span className={styles.caption}>{t.revealRightGap(rightGap)}</span>}
          <BigCard card={card} lime={won} />
          {won && (
            <span className={styles.flies}>
              <Icon name="arrow-down" size={20} />
              {t.revealCardFlies}
            </span>
          )}
          {stealLine}
        </div>
      </div>
    ),
  };
};

/**
 * The reveal stage in its own `PhoneWatch` frame (what `PhoneGame` builds from `watchRevealParts`).
 * @param props - The arguments of `watchRevealParts` plus the token, the round and the status row.
 * @returns the screen part under the header.
 */
export const WatchReveal = ({
  token,
  round,
  phaseChip,
  paused,
  ...args
}: WatchRevealArgs & {
  token: string;
  round: number;
  phaseChip: ReactNode;
  paused: boolean;
}): ReactNode => {
  const { body, panel, win } = watchRevealParts(args);
  return (
    <PhoneWatch
      t={args.t}
      me={args.me}
      token={token}
      stage="reveal"
      round={round}
      phaseChip={phaseChip}
      paused={paused}
      panel={panel}
      win={win}
    >
      {body}
    </PhoneWatch>
  );
};
