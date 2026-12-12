import { useRef, useState, type ReactNode } from 'react';

import type { ClockView, PublicCard, PublicPlayer, StealWindow, TableView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { gapBounds, yearColor } from '../../shared/timeline';
import { useMediaQuery } from '../../shared/useMediaQuery';
import { GapSlot } from '../../ui/GapSlot';
import { Icon } from '../../ui/Icon';
import { SongCard } from '../../ui/SongCard';
import { HostPlayPanel, hostStepOf, type HostPlay } from './HostPlayPanel';
import { PlayerList, type RowActionProps } from './PlayerList';
import { MysteryCard, StealCard } from './TimelineMarks';
import { HostStepTile, TurnClock, type ClockKind } from './TurnClock';
import { cardSizeOf } from './turnLayout';
import styles from './TurnMain.module.css';
import { turnProgressOf } from './turnProgress';
import { useFlip } from './useFlip';

const t = DICTIONARY.pl;
const MS_PER_S = 1_000;
/** Screen heights: above 900 px a 1080p TV, up to 780 px a small laptop (1280x720), between them the 1440x810 canvas. */
const TALL_SCREEN = '(min-height: 901px)';
const LOW_SCREEN = '(max-height: 780px)';

/**
 * A face-up year card in its year colour. The reveal still uses it; the turn timeline uses `SongCard`.
 * @param props - The card, plus the reveal's animation class and test id for the new card.
 * @returns the card.
 */
export const YearCard = ({
  card,
  className,
  testId = 'tv-card',
  children,
}: {
  card: PublicCard;
  className?: string;
  testId?: string;
  children?: ReactNode;
}): ReactNode => (
  <div
    className={className ? `${styles.card} ${className}` : styles.card}
    style={{ background: yearColor(card.year) }}
    data-testid={testId}
  >
    <span className={styles.cardArtist}>{card.artist}</span>
    <span className={styles.cardYear}>{card.year}</span>
    <span className={styles.cardTitle}>{card.title}</span>
    {children}
  </div>
);

/**
 * The turn on the TV: who plays, the clock of the step, their timeline (the "?" card at the gap the phone points at,
 * then at the locked gap) and the players.
 * @param props - Active player, everyone at the table, the table, the locked gap (null while guessing) and the
 * gap the phone points at (the picked gap of the title step too).
 * @returns the main part of the screen.
 */
export const TurnMain = ({
  active,
  players,
  table,
  gap,
  pickedGap,
  steal,
  clock,
  hostPlay,
  hostTurn = false,
  rowActions,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  /** The table: the turn order, the target, the late players. */
  table: TableView;
  gap: number | null;
  /** The gap the active phone points at before the lock-in, or null. */
  pickedGap: number | null;
  /** The steal window, or null before the lock-in. */
  steal: StealWindow | null;
  /** The clock of the step (the gap pick), or null. */
  clock: ClockView | null;
  /** The host's actions: the steps of a turn without a phone, and the gap pick of a thief without a phone. */
  hostPlay?: HostPlay;
  /** True when the active player has no phone: the host plays the turn in 4 steps on this screen. */
  hostTurn?: boolean;
  /** The host's steal and trade buttons on the row of a player. */
  rowActions?: (player: PublicPlayer) => RowActionProps;
}): ReactNode => {
  const { timeline } = active;
  // The gap the host clicked in step 1 is not sent before "Zatwierdź miejsce"
  const [selected, setSelected] = useState<number | null>(null);
  const tall = useMediaQuery(TALL_SCREEN);
  const low = useMediaQuery(LOW_SCREEN);
  const step = hostPlay && hostStepOf(pickedGap, steal);
  const turnStep = hostTurn ? step : undefined;
  // The host picks the gap on the timeline: the picked gap shows as a slot with the player's name, not as the "?" card
  const hostPicks = turnStep === 'place' || turnStep === 'title';
  const thief = steal?.thief;
  const thiefHostPicks =
    step === 'steal' && thief?.picking && players.find(({ id }) => id === thief.playerId)?.phone === false;
  // Where the "?" card stands on the timeline: the locked gap, else the one the phone (or the host) points at
  const shownGap = gap ?? pickedGap ?? (turnStep === 'place' ? selected : null);
  const mysteryGap = hostPicks ? null : shownGap;
  const pointed = gap === null && mysteryGap !== null;
  /** A click on a gap of the timeline, in the steps where the host picks one. */
  const clickGap = (index: number): void => {
    if (!hostPlay) return;
    if (turnStep === 'place') setSelected(index);
    else if (turnStep === 'title') hostPlay.act('pick', { gap: index });
    else if (thiefHostPicks && thief) hostPlay.act('steal', { playerId: thief.playerId, gap: index });
  };
  const gapClickable = hostPicks || !!thiefHostPicks;
  const picks = steal?.picks ?? [];
  // Many cards (the "?" card, unless it is a slot, and each stolen gap take a place too): smaller cards keep the timeline in two rows
  const size = cardSizeOf(
    timeline.length + (hostPicks ? 0 : 1) + picks.length,
    tall ? 'tall' : low ? 'low' : 'mid',
    gapClickable,
  );
  const pickAt = (index: number) => picks.find((pick) => pick.gap === index);
  const playerOf = (id: string) => players.find((player) => player.id === id);
  // The "?" card slides to each new gap the phone points at, and the cards make room for it
  const left = useRef<HTMLElement>(null);
  useFlip(left);
  /** A gap: empty space, a slot the host can click, or the card of the player who steals it. */
  const gapAt = (index: number): ReactNode => {
    const stealer = ((pick) => pick && playerOf(pick.playerId))(pickAt(index));
    // The steal is confirmed: the thief has paid the token, the card goes into this gap
    if (stealer) return <StealCard thief={stealer} size={size} className={styles.inGap} />;
    if (!gapClickable) return <span className={styles.spacer} />;
    const picked = hostPicks && index === shownGap;
    return (
      <GapSlot
        className={styles.slotButton}
        state={picked ? 'picked' : hostPicks ? 'idle' : 'steal'}
        color={active.color}
        tag={picked ? active.name : undefined}
        data-testid={`host-gap-${index}`}
        aria-label={t.gapLabel(gapBounds(timeline, index))}
        disabled={hostPlay?.busy}
        onClick={() => clickGap(index)}
      >
        {picked ? active.name : hostPicks ? t.gapHere : t.rowSteal}
      </GapSlot>
    );
  };
  /** The "?" card of the song that plays now, where the timeline needs it. */
  const mystery = (inGap: boolean): ReactNode => (
    <MysteryCard
      player={inGap ? active : undefined}
      size={inGap ? size : 'md'}
      pointed={pointed && inGap}
      className={inGap ? styles.inGap : undefined}
    />
  );
  const progress = turnProgressOf({ gap, pickedGap, steal });
  // A small screen has no room for the 140 px ring next to two rows of cards
  const ring = low ? 'md' : 'lg';
  /** The clock on the right of the hero: the steal window, the thief's pick, or the step the phone plays. */
  const heroClock = (): ReactNode => {
    if (turnStep === 'place' || turnStep === 'title') {
      return <HostStepTile step={turnStep} clock={clock && clock.name !== 'thiefPick' ? clock : null} />;
    }
    if (clock?.name === 'thiefPick' && steal) {
      return <TurnClock kind="thief" clock={clock} progress={progress} stealWindow={steal} size={ring} />;
    }
    if (steal) return <TurnClock kind="steal" clock={steal} progress={progress} size={ring} />;
    const kinds: Partial<Record<ClockView['name'], ClockKind>> = { title: 'title', gapPick: 'pick' };
    const kind = clock && kinds[clock.name];
    return clock && kind && <TurnClock kind={kind} clock={clock} progress={progress} size={ring} />;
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
            {turnStep && (
              <div className={styles.state}>
                <Icon name="audio-lines" size={22} />
                <span data-testid="turn-state">
                  {turnStep === 'place'
                    ? t.hostStatus.place(active.name)
                    : turnStep === 'title'
                      ? t.hostStatus.title
                      : t.hostStatus.steal}
                </span>
              </div>
            )}
          </div>
          <div className={styles.right}>
            {shownGap === null && !hostPicks && mystery(false)}
            {heroClock()}
          </div>
        </div>

        <div className={styles.timelineBox}>
          <div className={styles.timelineHead}>
            <h2 className={styles.timelineTitle}>{t.timelineTitle(active.name, timeline.length)}</h2>
            <span className={styles.olderNewer}>{t.olderNewer}</span>
          </div>
          <div className={styles.timeline} data-testid="tv-timeline" data-size={size}>
            {timeline.map((card, i) => (
              // The list only grows by one card per turn; the index is a stable enough key
              <div key={i} className={styles.slot}>
                {i === mysteryGap ? mystery(true) : gapAt(i)}
                <SongCard card={card} size={size} data-testid="tv-card" data-flip={`card-${i}`} />
              </div>
            ))}
            {mysteryGap === timeline.length ? mystery(true) : gapAt(timeline.length)}
          </div>
        </div>
        {hostPlay && turnStep && (
          <HostPlayPanel
            active={active}
            players={players}
            pending={table.pending}
            step={turnStep}
            gap={shownGap}
            steal={steal}
            titleSeconds={clock?.name === 'title' ? Math.round(clock.durationMs / MS_PER_S) : undefined}
            hostPlay={hostPlay}
          />
        )}
      </section>

      <PlayerList active={active} players={players} table={table} rowActions={rowActions} />
    </main>
  );
};
