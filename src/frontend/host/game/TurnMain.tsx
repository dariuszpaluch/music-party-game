import { Fragment, type CSSProperties, type ReactNode } from 'react';
import type { PublicCard, PublicPlayer } from '../../../shared/game';
import { Coins } from '../../shared/Coins';
import { DICTIONARY } from '../../shared/i18n';
import { Icon } from '../../shared/Icon';
import { decadeColor, gapBounds } from '../../shared/timeline';
import styles from './TurnMain.module.css';

const t = DICTIONARY.pl;
/** Bars of the "?" card: colour and height in px, as in the design. */
const MYSTERY_BARS = [
  ['#B992FF', 16],
  ['#FFA43A', 22],
  ['#FF6B9E', 12],
  ['#3DDBB0', 26],
  ['#FFE15A', 18],
  ['#4FC3F7', 14],
  ['#B8F15A', 20],
  ['#E8C9A0', 10],
] as const;

/**
 * A face-up year card in its decade colour.
 * @param props - The card.
 * @returns the card.
 */
const YearCard = ({ card }: { card: PublicCard }): ReactNode => (
  <div className={styles.card} style={{ background: decadeColor(card.year) }} data-testid="tv-card">
    <span className={styles.cardArtist}>{card.artist}</span>
    <span className={styles.cardYear}>{card.year}</span>
    <span className={styles.cardTitle}>{card.title}</span>
  </div>
);

/**
 * The dark "?" card of the song that plays now.
 * @param props - The active player, shown above the card when it stands in the timeline.
 * @returns the card.
 */
export const MysteryCard = ({ player }: { player?: PublicPlayer }): ReactNode => (
  <div className={styles.mystery} data-testid="mystery-card">
    {player && (
      <span className={styles.mysteryLabel} style={{ background: player.color }}>
        {player.name}
      </span>
    )}
    <span className={styles.bars} aria-hidden="true">
      {MYSTERY_BARS.map(([color, height], i) => (
        <span key={color} style={{ background: color, height, animationDelay: `${i * -0.17}s` }} />
      ))}
    </span>
    <span className={styles.mysteryMark}>?</span>
    <span className={styles.mysteryText}>{t.playingNowCard}</span>
  </div>
);

/**
 * The turn on the TV: who plays, their timeline (the "?" card at the locked gap) and the players.
 * @param props - Active player, everyone at the table, the late players and the locked gap (null while guessing).
 * @returns the main part of the screen.
 */
export const TurnMain = ({
  active,
  players,
  pending,
  gap,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  /** Late players (ids) who play from the next round. */
  pending: string[];
  gap: number | null;
}): ReactNode => {
  const { timeline } = active;
  return (
    <main className={styles.main}>
      <section className={styles.left}>
        <div className={styles.nowPlaying}>
          <div className={styles.who}>
            <span className={styles.kicker}>{t.nowPlaying}</span>
            <div className={styles.nameRow}>
              <span className={styles.bigDot} style={{ background: active.color }} />
              <h1 className={styles.name} data-testid="active-player">
                {active.name}
              </h1>
            </div>
            <div className={styles.state}>
              <Icon name="audio-lines" size={22} />
              <span data-testid="turn-state">
                {gap === null
                  ? active.phone
                    ? t.pickingGap
                    : t.pickingGapHost
                  : t.lockedGap(t.gapShort(gapBounds(timeline, gap)))}
              </span>
            </div>
          </div>
          {gap === null && <MysteryCard />}
        </div>

        <div className={styles.timelineBox}>
          <div className={styles.timelineHead}>
            <h2 className={styles.timelineTitle}>{t.timelineTitle(active.name, timeline.length)}</h2>
            <span className={styles.olderNewer}>{t.olderNewer}</span>
          </div>
          <div className={styles.timeline} data-testid="tv-timeline">
            {timeline.map((card, i) => (
              // The list only grows by one card per turn; the index is a stable enough key
              <Fragment key={i}>
                {i === gap ? <MysteryCard player={active} /> : <span className={styles.gap} />}
                <YearCard card={card} />
              </Fragment>
            ))}
            {gap === timeline.length ? <MysteryCard player={active} /> : <span className={styles.gap} />}
          </div>
        </div>
      </section>

      <aside className={styles.players} aria-labelledby="players-title">
        <h2 id="players-title" className={styles.playersTitle}>
          {t.playersTitle}
        </h2>
        <ul className={styles.playerList}>
          {players.map((player) => (
            <li
              key={player.id}
              className={player.id === active.id ? `${styles.player} ${styles.activePlayer}` : styles.player}
              style={{ '--player': player.color } as CSSProperties}
              data-testid="tv-player"
              data-player-id={player.id}
              data-pending={pending.includes(player.id)}
            >
              <span className={styles.dot} style={{ background: player.color }} />
              <span className={styles.nameAndCoins}>
                <span className={styles.playerName}>{player.name}</span>
                {pending.includes(player.id) && (
                  <span className={styles.pendingTag} data-testid="tv-pending">
                    {t.playerFromNextRound}
                  </span>
                )}
                <Coins count={player.tokens} size={14} />
              </span>
              <span className={styles.count}>
                <span className={styles.countValue} data-testid="tv-card-count">
                  {player.timeline.length}
                </span>
                <span className={styles.countUnit}>{t.cardsUnit(player.timeline.length)}</span>
              </span>
            </li>
          ))}
        </ul>
      </aside>
    </main>
  );
};
