import { useRef, useState, type ReactNode } from 'react';

import type { AnswerMode, AskStep, ClockView, PlayerWithSpends, PublicPlayer, TableView } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { positionBounds } from '../../shared/timeline';
import { Icon } from '../../ui/Icon';
import { PositionButton } from '../../ui/PositionButton';
import { SongCard } from '../../ui/SongCard';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { useTvText } from '../tvLang';
import { HostPlayPanel, hostStepOf, type HostPlay } from './HostPlayPanel';
import { PlayerList, type RowActionProps } from './PlayerList';
import { MysteryCard, StealCard } from './TimelineMarks';
import { HostStepTile, TurnClock, type ClockKind } from './TurnClock';
import { cardSizeOf, LOW_SCREEN, screenTierOf, TALL_SCREEN, type TimelineLayout } from './turnLayout';
import styles from './TurnMain.module.css';
import { useFlip } from './useFlip';

const MS_PER_S = 1_000;

const askStateOf = (
  t: Dictionary,
  {
    ask,
    name,
    answering,
    isStealing,
  }: {
    ask: AskStep | null | undefined;
    name: string;
    answering: string;
    isStealing: boolean;
  },
): string | null => {
  if (ask === 'open') {
    return t.askTv(name);
  }

  if (ask === 'no') {
    return t.noTitleTv(name);
  }

  return ask === 'yes' && !isStealing ? answering : null;
};

const positionStateOf = (isSelection: boolean, hostSelects: boolean): 'selection' | 'idle' | 'steal' => {
  if (isSelection) {
    return 'selection';
  }

  return hostSelects ? 'idle' : 'steal';
};

const timelineLayoutOf = ({
  positionClickable,
  hasHostPanel,
}: {
  positionClickable: boolean;
  hasHostPanel: boolean;
}): TimelineLayout => {
  if (positionClickable) {
    return 'positions';
  }

  return hasHostPanel ? 'hostPanel' : 'turn';
};

export const TurnMain = ({
  active,
  players,
  table,
  nextId,
  answerMode = 'type',
  hostPlay,
  hostTurn = false,
  rowActions,
  onPodiumEntered,
}: {
  active: PublicPlayer;
  players: PlayerWithSpends[];
  table: TableView;
  nextId: string | undefined;
  answerMode?: AnswerMode;
  hostPlay?: HostPlay;
  hostTurn?: boolean;
  rowActions?: (player: PlayerWithSpends) => RowActionProps;
  onPodiumEntered?: () => void;
}): ReactNode => {
  const t = useTvText();
  const { position, confirmedSelection, selection, steal, clock, ask } = table.turn;
  const { timeline } = active;
  const [hostSelection, setHostSelection] = useState<number | null>(null);
  const tall = useMediaQuery(TALL_SCREEN);
  const low = useMediaQuery(LOW_SCREEN);
  const step = hostPlay && hostStepOf(confirmedSelection, steal);
  const turnStep = hostTurn ? step : undefined;
  const answering = answerMode === 'voice' ? t.sayingTv(active.name) : t.typingTitleTv(active.name);
  const askState = askStateOf(t, { ask, name: active.name, answering, isStealing: steal !== null });
  const hostSelects = turnStep === 'place' || turnStep === 'answerStep';
  const thief = steal?.thief;
  const hostSelectsForThief =
    step === 'steal' && thief?.selecting && players.find(({ id }) => id === thief.playerId)?.phone === false;
  const hostStatus = {
    place: t.hostStatus.place(active.name),
    answerStep: t.hostStatus.answerStep,
    steal: t.hostStatus.steal,
  };
  const turnState = turnStep ? hostStatus[turnStep] : askState;
  const shownPosition = position ?? selection ?? confirmedSelection ?? (turnStep === 'place' ? hostSelection : null);
  const mysteryPosition = hostSelects ? null : shownPosition;
  const pointed = position === null && mysteryPosition !== null;

  const clickPosition = (index: number): void => {
    if (!hostPlay) {
      return;
    }

    if (turnStep === 'place') {
      setHostSelection(index);
    } else if (turnStep === 'answerStep') {
      hostPlay.act({ name: 'hostConfirm', position: index });
    } else if (hostSelectsForThief && thief) {
      hostPlay.act({ name: 'hostConfirmSteal', playerId: thief.playerId, position: index });
    }
  };

  const positionClickable = hostSelects || !!hostSelectsForThief;
  const hasHostPanel = !!(hostPlay && turnStep);
  const confirmedSelections = steal?.confirmedSelections ?? [];
  const size = cardSizeOf(
    timeline.length + (hostSelects ? 0 : 1) + confirmedSelections.length,
    screenTierOf({ tall, low }),
    timelineLayoutOf({ positionClickable, hasHostPanel }),
  );
  const confirmedSelectionAt = (index: number) => confirmedSelections.find((confirmed) => confirmed.position === index);
  const playerOf = (id: string) => players.find((player) => player.id === id);
  const left = useRef<HTMLElement>(null);
  useFlip(left);

  const positionAt = (index: number): ReactNode => {
    const thiefHere = ((confirmed) => confirmed && playerOf(confirmed.playerId))(confirmedSelectionAt(index));

    if (thiefHere) {
      return <StealCard thief={thiefHere} size={size} className={styles.inPosition} />;
    }

    if (!positionClickable) {
      return <span className={styles.spacer} />;
    }

    const isSelection = hostSelects && index === shownPosition;
    const positionState = positionStateOf(isSelection, hostSelects);
    const buttonLabel = { selection: active.name, idle: t.positionHere, steal: t.rowSteal }[positionState];

    return (
      <PositionButton
        className={styles.positionButton}
        state={positionState}
        color={active.color}
        tag={isSelection ? active.name : undefined}
        data-testid={`host-position-${index}`}
        aria-label={t.positionLabel(positionBounds(timeline, index))}
        disabled={hostPlay?.busy}
        onClick={() => clickPosition(index)}
      >
        {buttonLabel}
      </PositionButton>
    );
  };

  const mystery = (inPosition: boolean): ReactNode => (
    <MysteryCard
      player={inPosition ? active : undefined}
      size={inPosition ? size : 'md'}
      pointed={pointed && inPosition}
      className={inPosition ? styles.inPosition : styles.heroMystery}
    />
  );
  const clockSize = low ? 'md' : 'lg';

  const heroClock = (): ReactNode => {
    if (turnStep === 'place' || turnStep === 'answerStep') {
      return <HostStepTile step={turnStep} clock={clock && clock.name !== 'thiefSelection' ? clock : null} />;
    }

    if (clock?.name === 'thiefSelection' && steal) {
      return <TurnClock kind="thief" clock={clock} stealWindow={steal} size={clockSize} />;
    }

    if (steal) {
      return <TurnClock kind="steal" clock={steal} size={clockSize} />;
    }

    const kinds: Partial<Record<ClockView['name'], ClockKind>> = {
      answerStep: 'answerStep',
      selection: 'selection',
      ask: 'ask',
    };
    const kind = clock && kinds[clock.name];

    return clock && kind && <TurnClock kind={kind} clock={clock} size={clockSize} answerMode={answerMode} />;
  };

  return (
    <main className={styles.main}>
      <section className={styles.left} ref={left} data-host-panel={hasHostPanel}>
        <div className={styles.nowPlaying}>
          <div className={styles.who}>
            <PlayerAvatar avatar={active.avatar} className={styles.bigAvatar} />
            <span className={styles.kicker}>{t.nowPlaying}</span>
            <h1 className={styles.name} data-testid="active-player">
              {active.name}
            </h1>
            {(turnStep || askState) && (
              <div className={styles.state}>
                <Icon name="audio-lines" size={22} />
                <span data-testid="turn-state">{turnState}</span>
              </div>
            )}
          </div>
          <div className={styles.right}>
            {shownPosition === null && !hostSelects && mystery(false)}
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
              <div key={i} className={styles.pair}>
                {i === mysteryPosition ? mystery(true) : positionAt(i)}
                <SongCard card={card} size={size} data-testid="tv-card" data-flip={`card-${i}`} />
              </div>
            ))}
            {mysteryPosition === timeline.length ? mystery(true) : positionAt(timeline.length)}
          </div>
        </div>
        {hasHostPanel && (
          <HostPlayPanel
            active={active}
            players={players}
            step={turnStep}
            position={shownPosition}
            steal={steal}
            answerStepSeconds={clock?.name === 'answerStep' ? Math.round(clock.durationMs / MS_PER_S) : undefined}
            hostPlay={hostPlay}
          />
        )}
      </section>

      <PlayerList
        active={active}
        players={players}
        table={table}
        nextId={nextId}
        rowActions={rowActions}
        onPodiumEntered={onPodiumEntered}
      />
    </main>
  );
};
