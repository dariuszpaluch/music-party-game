import { useRef, useState, type CSSProperties, type ReactNode } from 'react';

import type { ClockView, PublicCard, PublicPlayer, StealWindow } from '../../../shared/game';
import { Coins } from '../../shared/Coins';
import { DICTIONARY } from '../../shared/i18n';
import { Icon } from '../../shared/Icon';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { gapBounds, yearColor } from '../../shared/timeline';
import { Countdown } from './Countdown';
import { HostPlayPanel, hostStepOf, type HostPlay } from './HostPlayPanel';
import styles from './TurnMain.module.css';
import { useFlip } from './useFlip';

const t = DICTIONARY.pl;
const MS_PER_S = 1_000;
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
 * A face-up year card in its year colour.
 * @param props - The card, plus the reveal's animation class and test id for the new card, and the key that lets it
 * slide when it moves (`useFlip`).
 * @returns the card.
 */
export const YearCard = ({
  card,
  className,
  testId = 'tv-card',
  flip,
  children,
}: {
  card: PublicCard;
  className?: string;
  testId?: string;
  flip?: string;
  children?: ReactNode;
}): ReactNode => (
  <div
    className={className ? `${styles.card} ${className}` : styles.card}
    style={{ background: yearColor(card.year) }}
    data-testid={testId}
    data-flip={flip}
  >
    <span className={styles.cardArtist}>{card.artist}</span>
    <span className={styles.cardYear}>{card.year}</span>
    <span className={styles.cardTitle}>{card.title}</span>
    {children}
  </div>
);

/**
 * The dark "?" card of the song that plays now.
 * @param props - The active player, shown above the card when it stands in the timeline; `pointed` while the player
 * only points at the gap on the phone (dashed), not locked in yet.
 * @returns the card.
 */
export const MysteryCard = ({ player, pointed = false }: { player?: PublicPlayer; pointed?: boolean }): ReactNode => (
  <div
    className={pointed ? `${styles.mystery} ${styles.pointed}` : styles.mystery}
    data-testid="mystery-card"
    data-pointed={pointed}
    data-flip="mystery"
  >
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
 * The turn on the TV: who plays, their timeline (the "?" card at the gap the phone points at, then at the locked gap)
 * and the players.
 * @param props - Active player, everyone at the table, the late players, the locked gap (null while guessing) and the
 * gap the phone points at (the picked gap of the title step too).
 * @returns the main part of the screen.
 */
export const TurnMain = ({
  active,
  players,
  pending,
  gap,
  pickedGap,
  steal,
  clock,
  hostPlay,
  rowActions,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  /** Late players (ids) who play from the next round. */
  pending: string[];
  gap: number | null;
  /** The gap the active phone points at before the lock-in, or null. */
  pickedGap: number | null;
  /** The steal window, or null before the lock-in. */
  steal: StealWindow | null;
  /** The clock of the step (the gap pick), or null. */
  clock: ClockView | null;
  /** Set when the active player has no phone: the host plays the turn in 4 steps on this screen. */
  hostPlay?: HostPlay;
  /** Buttons on the row of a player (the host's steal and trade). */
  rowActions?: (player: PublicPlayer) => ReactNode;
}): ReactNode => {
  const { timeline } = active;
  // The gap the host clicked in step 1 is not sent before "Zatwierdź miejsce"
  const [selected, setSelected] = useState<number | null>(null);
  const step = hostPlay && hostStepOf(pickedGap, steal);
  const thief = steal?.thief;
  const thiefHostPicks =
    step === 'steal' && thief?.picking && players.find(({ id }) => id === thief.playerId)?.phone === false;
  // Where the "?" card stands on the timeline: the locked gap, else the one the phone (or the host) points at
  const shownGap = gap ?? pickedGap ?? (step === 'place' ? selected : null);
  const pointed = gap === null && shownGap !== null;
  /** A click on a gap of the timeline, in the steps where the host picks one. */
  const clickGap = (index: number): void => {
    if (!hostPlay) return;
    if (step === 'place') setSelected(index);
    else if (step === 'title') hostPlay.act('pick', { gap: index });
    else if (thiefHostPicks && thief) hostPlay.act('steal', { playerId: thief.playerId, gap: index });
  };
  const gapClickable = step === 'place' || step === 'title' || thiefHostPicks;
  const picks = steal?.picks ?? [];
  const pickAt = (index: number) => picks.find((pick) => pick.gap === index);
  const playerOf = (id: string) => players.find((player) => player.id === id);
  // The "?" card slides to each new gap the phone points at, and the cards make room for it
  const left = useRef<HTMLElement>(null);
  useFlip(left);
  /** A gap: empty space, or the dashed frame with the name of the player who steals it. */
  const gapAt = (index: number): ReactNode => {
    const pick = pickAt(index);
    const stealer = pick && playerOf(pick.playerId);
    if (!stealer && gapClickable) {
      return (
        <button
          type="button"
          className={styles.gapButton}
          data-testid={`host-gap-${index}`}
          aria-label={t.gapLabel(gapBounds(timeline, index))}
          disabled={hostPlay?.busy}
          onClick={() => clickGap(index)}
        />
      );
    }
    if (!stealer) return <span className={styles.gap} />;
    return (
      <span className={styles.stealGap} data-testid="steal-gap" style={{ '--player': stealer.color } as CSSProperties}>
        <span className={styles.stealChip}>{stealer.name}</span>
      </span>
    );
  };
  return (
    <main className={styles.main}>
      <section className={styles.left} ref={left}>
        <div className={styles.nowPlaying}>
          <div className={styles.who}>
            <span className={styles.kicker}>{t.nowPlaying}</span>
            <div className={styles.nameRow}>
              <PlayerAvatar avatar={active.avatar} className={styles.bigAvatar} />
              <h1 className={styles.name} data-testid="active-player">
                {active.name}
              </h1>
            </div>
            <div className={styles.state}>
              <Icon name="audio-lines" size={22} />
              <span data-testid="turn-state">
                {gap !== null
                  ? t.lockedGap(t.gapShort(gapBounds(timeline, gap)))
                  : pickedGap !== null
                    ? clock?.name === 'title'
                      ? t.typingGapState(t.gapShort(gapBounds(timeline, pickedGap)))
                      : t.pointedGap(t.gapShort(gapBounds(timeline, pickedGap)))
                    : active.phone
                      ? t.pickingGap
                      : t.pickingGapHost}
              </span>
            </div>
          </div>
          {shownGap === null && <MysteryCard />}
          {steal && clock?.name !== 'thiefPick' && (
            <Countdown countdown={steal} kind="steal" call={t.stealTv} lead={t.stealTvLead} />
          )}
          {clock?.name === 'thiefPick' && (
            <Countdown
              countdown={clock}
              kind="thief"
              call={t.thiefTvCall}
              lead={t.thiefTvLead(
                playerOf(steal?.thief?.playerId ?? '')?.name ?? '',
                Math.round(clock.durationMs / MS_PER_S),
              )}
            />
          )}
          {clock?.name === 'title' && (
            <Countdown
              countdown={clock}
              kind="title"
              call={t.typingTv(active.name)}
              lead={t.typingTvLead(Math.round(clock.durationMs / MS_PER_S))}
            />
          )}
          {clock?.name === 'gapPick' && (
            <Countdown
              countdown={clock}
              kind="pick"
              call={t.gapPickTv}
              lead={t.gapPickTvLead(active.name, Math.round(clock.durationMs / MS_PER_S))}
            />
          )}
        </div>

        <div className={styles.timelineBox}>
          <div className={styles.timelineHead}>
            <h2 className={styles.timelineTitle}>{t.timelineTitle(active.name, timeline.length)}</h2>
            <span className={styles.olderNewer}>{t.olderNewer}</span>
          </div>
          <div className={styles.timeline} data-testid="tv-timeline">
            {timeline.map((card, i) => (
              // The list only grows by one card per turn; the index is a stable enough key
              <div key={i} className={styles.slot}>
                {i === shownGap ? <MysteryCard player={active} pointed={pointed} /> : gapAt(i)}
                <YearCard card={card} flip={`card-${i}`} />
              </div>
            ))}
            {shownGap === timeline.length ? <MysteryCard player={active} pointed={pointed} /> : gapAt(timeline.length)}
          </div>
          {picks.length > 0 && (
            <div className={styles.steals} data-testid="steal-list">
              <span className={styles.stealsLabel}>{t.stealsLabel}</span>
              {picks.map((pick) => {
                const stealer = playerOf(pick.playerId);
                return (
                  stealer && (
                    <span key={pick.playerId} className={styles.stealItem} data-testid="steal-item">
                      <PlayerAvatar avatar={stealer.avatar} className={styles.stealAvatar} />
                      {t.stealChip(stealer.name, t.gapShort(gapBounds(timeline, pick.gap)))}
                    </span>
                  )
                );
              })}
            </div>
          )}
        </div>
        {hostPlay && step && (
          <HostPlayPanel
            active={active}
            players={players}
            pending={pending}
            step={step}
            gap={shownGap}
            steal={steal}
            hostPlay={hostPlay}
          />
        )}
      </section>

      <PlayerList active={active} players={players} pending={pending} rowActions={rowActions} />
    </main>
  );
};

/**
 * The players at the table with their tokens and card counts; the active one is outlined in their colour.
 * @param props - Active player, everyone at the table and the late players (ids).
 * @returns the side panel.
 */
export const PlayerList = ({
  active,
  players,
  pending,
  rowActions,
  gainedId,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  pending: string[];
  /** Buttons on the row of a player (the host's steal and trade for a player without a phone). */
  rowActions?: (player: PublicPlayer) => ReactNode;
  /** The player who got a card in the reveal: their count ticks up with a "+1". */
  gainedId?: string;
}): ReactNode => (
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
          <PlayerAvatar avatar={player.avatar} className={styles.avatar} />
          <span className={styles.nameAndCoins}>
            <span className={styles.playerName}>{player.name}</span>
            {pending.includes(player.id) && (
              <span className={styles.pendingTag} data-testid="tv-pending">
                {t.playerFromNextRound}
              </span>
            )}
            <Coins count={player.tokens} size={14} />
            {rowActions?.(player)}
          </span>
          <span className={styles.count}>
            {player.id === gainedId && (
              <span className={styles.plusOne} data-testid="tv-card-gain">
                +1
              </span>
            )}
            <span className={styles.countWindow}>
              <span className={player.id === gainedId ? styles.countTick : undefined}>
                {player.id === gainedId && (
                  <span className={`${styles.countValue} ${styles.countOld}`} aria-hidden="true">
                    {player.timeline.length - 1}
                  </span>
                )}
                <span className={styles.countValue} data-testid="tv-card-count">
                  {player.timeline.length}
                </span>
              </span>
            </span>
            <span className={styles.countUnit}>{t.cardsUnit(player.timeline.length)}</span>
          </span>
        </li>
      ))}
    </ul>
  </aside>
);
