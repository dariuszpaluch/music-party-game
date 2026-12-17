import { useRef, useState, type ReactNode } from 'react';

import type { AnswerMode, AskStep, ClockView, PublicPlayer, StealWindow, TableView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { gapBounds } from '../../shared/timeline';
import { GapSlot } from '../../ui/GapSlot';
import { Icon } from '../../ui/Icon';
import { SongCard } from '../../ui/SongCard';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { HostPlayPanel, hostStepOf, type HostPlay } from './HostPlayPanel';
import { PlayerList, type RowActionProps } from './PlayerList';
import { MysteryCard, StealCard } from './TimelineMarks';
import { HostStepTile, TurnClock, type ClockKind } from './TurnClock';
import { cardSizeOf, LOW_SCREEN, screenTierOf, TALL_SCREEN } from './turnLayout';
import styles from './TurnMain.module.css';
import { useFlip } from './useFlip';

const t = DICTIONARY.pl;
const MS_PER_S = 1_000;

const askStateOf = ({
  ask,
  name,
  answering,
  isStealing,
}: {
  ask: AskStep | null | undefined;
  name: string;
  answering: string;
  isStealing: boolean;
}): string | null => {
  if (ask === 'open') {
    return t.askTv(name);
  }

  if (ask === 'no') {
    return t.noTitleTv(name);
  }

  return ask === 'yes' && !isStealing ? answering : null;
};

const slotStateOf = (isPicked: boolean, isHostPicking: boolean): 'picked' | 'idle' | 'steal' => {
  if (isPicked) {
    return 'picked';
  }

  return isHostPicking ? 'idle' : 'steal';
};

export const TurnMain = ({
  active,
  players,
  table,
  gap,
  pickedGap,
  selectedGap,
  steal,
  clock,
  ask = null,
  answerMode = 'type',
  hostPlay,
  hostTurn = false,
  rowActions,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  table: TableView;
  gap: number | null;
  pickedGap: number | null;
  selectedGap: number | null;
  steal: StealWindow | null;
  clock: ClockView | null;
  ask?: AskStep | null;
  answerMode?: AnswerMode;
  hostPlay?: HostPlay;
  hostTurn?: boolean;
  rowActions?: (player: PublicPlayer) => RowActionProps;
}): ReactNode => {
  const { timeline } = active;
  // The gap the host clicked in step 1 is not sent before "Zatwierdź miejsce"
  const [selected, setSelected] = useState<number | null>(null);
  const tall = useMediaQuery(TALL_SCREEN);
  const low = useMediaQuery(LOW_SCREEN);
  const step = hostPlay && hostStepOf(pickedGap, steal);
  const turnStep = hostTurn ? step : undefined;
  const answering = answerMode === 'voice' ? t.sayingTv(active.name) : t.typingTitleTv(active.name);
  // TAK shows the title step; once the steal window opens, the line goes
  const askState = askStateOf({ ask, name: active.name, answering, isStealing: steal !== null });
  // The host picks the gap on the timeline: the picked gap shows as a slot with the player's name, not as the "?" card
  const hostPicks = turnStep === 'place' || turnStep === 'title';
  const thief = steal?.thief;
  const thiefHostPicks =
    step === 'steal' && thief?.picking && players.find(({ id }) => id === thief.playerId)?.phone === false;
  const hostStatus = { place: t.hostStatus.place(active.name), title: t.hostStatus.title, steal: t.hostStatus.steal };
  const turnState = turnStep ? hostStatus[turnStep] : askState;
  const shownGap = gap ?? selectedGap ?? pickedGap ?? (turnStep === 'place' ? selected : null);
  const mysteryGap = hostPicks ? null : shownGap;
  const pointed = gap === null && mysteryGap !== null;

  const clickGap = (index: number): void => {
    if (!hostPlay) {
      return;
    }

    if (turnStep === 'place') {
      setSelected(index);
    } else if (turnStep === 'title') {
      hostPlay.act('pick', { gap: index });
    } else if (thiefHostPicks && thief) {
      hostPlay.act('steal', { playerId: thief.playerId, gap: index });
    }
  };

  const gapClickable = hostPicks || !!thiefHostPicks;
  const picks = steal?.picks ?? [];
  // Many cards (the "?" card, unless it is a slot, and each stolen gap take a place too): smaller cards keep the timeline in two rows
  const size = cardSizeOf(
    timeline.length + (hostPicks ? 0 : 1) + picks.length,
    screenTierOf({ tall, low }),
    gapClickable,
  );
  const pickAt = (index: number) => picks.find((pick) => pick.gap === index);
  const playerOf = (id: string) => players.find((player) => player.id === id);
  const left = useRef<HTMLElement>(null);
  useFlip(left);

  const gapAt = (index: number): ReactNode => {
    const stealer = ((pick) => pick && playerOf(pick.playerId))(pickAt(index));

    // The steal is confirmed: the thief has paid the token, the card goes into this gap
    if (stealer) {
      return <StealCard thief={stealer} size={size} className={styles.inGap} />;
    }

    if (!gapClickable) {
      return <span className={styles.spacer} />;
    }

    const picked = hostPicks && index === shownGap;
    const slotState = slotStateOf(picked, hostPicks);
    const slotLabel = { picked: active.name, idle: t.gapHere, steal: t.rowSteal }[slotState];

    return (
      <GapSlot
        className={styles.slotButton}
        state={slotState}
        color={active.color}
        tag={picked ? active.name : undefined}
        data-testid={`host-gap-${index}`}
        aria-label={t.gapLabel(gapBounds(timeline, index))}
        disabled={hostPlay?.busy}
        onClick={() => clickGap(index)}
      >
        {slotLabel}
      </GapSlot>
    );
  };

  const mystery = (inGap: boolean): ReactNode => (
    <MysteryCard
      player={inGap ? active : undefined}
      size={inGap ? size : 'md'}
      pointed={pointed && inGap}
      className={inGap ? styles.inGap : undefined}
    />
  );
  // A small screen has no room for the 140 px ring next to two rows of cards
  const ring = low ? 'md' : 'lg';

  const heroClock = (): ReactNode => {
    if (turnStep === 'place' || turnStep === 'title') {
      return <HostStepTile step={turnStep} clock={clock && clock.name !== 'thiefPick' ? clock : null} />;
    }

    if (clock?.name === 'thiefPick' && steal) {
      return <TurnClock kind="thief" clock={clock} stealWindow={steal} size={ring} />;
    }

    if (steal) {
      return <TurnClock kind="steal" clock={steal} size={ring} />;
    }

    const kinds: Partial<Record<ClockView['name'], ClockKind>> = { title: 'title', gapPick: 'pick', ask: 'ask' };
    const kind = clock && kinds[clock.name];

    return clock && kind && <TurnClock kind={kind} clock={clock} size={ring} answerMode={answerMode} />;
  };

  return (
    <main className={styles.main}>
      <section className={styles.left} ref={left} data-host-panel={!!(hostPlay && turnStep)}>
        <div className={styles.nowPlaying}>
          <div className={styles.who}>
            <span className={styles.kicker}>{t.nowPlaying}</span>
            <div className={styles.nameRow}>
              <PlayerAvatar avatar={active.avatar} className={styles.bigAvatar} />
              <h1 className={styles.name} data-testid="active-player">
                {active.name}
              </h1>
            </div>
            {(turnStep || askState) && (
              <div className={styles.state}>
                <Icon name="audio-lines" size={22} />
                <span data-testid="turn-state">{turnState}</span>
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
