import { useRef, useState, type ReactNode } from 'react';

import type { AnswerMode, AskStep, PlayerWithSpends, PublicPlayer, TableView, TvPlayer } from '../../../../shared/game';
import type { Dictionary } from '../../../shared/i18n';
import { positionBounds } from '../../../shared/timeline';
import { PositionButton } from '../../../ui/PositionButton';
import { SongCard } from '../../../ui/SongCard';
import { useMediaQuery } from '../../../ui/useMediaQuery';
import { useTvText } from '../../tvLang';
import { PlayerBoard } from '../PlayerBoard';
import { PlayerList, type RowActionProps } from '../PlayerList';
import { PlayerTab } from '../PlayerTab';
import { TvTimeline, type TimelinePlace } from '../TvTimeline';
import { HostPlayPanel, hostStepOf, type HostPlay } from './HostPlayPanel';
import { MysteryCard } from './MysteryCard';
import { StealCard } from './StealCard';
import { cardSizeOf, LOW_SCREEN, screenTierOf, TALL_SCREEN } from './turnLayout';
import styles from './TurnMain.module.css';
import { TurnSong } from './TurnSong';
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
  players: TvPlayer[];
  table: TableView;
  nextId: string | undefined;
  answerMode?: AnswerMode;
  hostPlay?: HostPlay;
  hostTurn?: boolean;
  rowActions?: (player: PlayerWithSpends) => RowActionProps;
  onPodiumEntered?: () => void;
}): ReactNode => {
  const t = useTvText();
  const { position, confirmedSelection, steal, clock, ask } = table.turn;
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
  const shownPosition = position ?? confirmedSelection ?? (turnStep === 'place' ? hostSelection : null);
  const mysteryPosition = hostSelects ? null : (position ?? confirmedSelection);
  const pointed = position === null && mysteryPosition !== null;

  const clickPosition = (index: number): void => {
    if (!hostPlay) {
      return;
    }

    if (turnStep === 'place') {
      setHostSelection(index);
    } else if (turnStep === 'answerStep') {
      void hostPlay.actions.hostConfirm({ position: index });
    } else if (hostSelectsForThief && thief) {
      void hostPlay.actions.hostConfirmSteal({ playerId: thief.playerId, position: index });
    }
  };

  const positionAction = hostSelectsForThief ? 'hostConfirmSteal' : 'hostConfirm';
  const positionClickable = hostSelects || !!hostSelectsForThief;
  const hasHostPanel = !!(hostPlay && turnStep);
  const confirmedSelections = steal?.confirmedSelections ?? [];
  const size = cardSizeOf(
    timeline.length + (hostSelects ? 0 : 1) + confirmedSelections.length,
    screenTierOf({ tall, low }),
  );

  const thiefAt = (index: number) => {
    const confirmed = confirmedSelections.find((selection) => selection.position === index);

    return confirmed && players.find((player) => player.id === confirmed.playerId);
  };

  const left = useRef<HTMLElement>(null);
  useFlip(left);

  const positionAt = (index: number): ReactNode => {
    const thiefHere = thiefAt(index);

    if (thiefHere) {
      return <StealCard thief={thiefHere} size={size} className={styles.inPosition} />;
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
        disabled={hostPlay && (hostPlay.sending || !hostPlay.can[positionAction])}
        onClick={() => clickPosition(index)}
      >
        {buttonLabel}
      </PositionButton>
    );
  };

  const mystery = <MysteryCard player={active} size={size} pointed={pointed} className={styles.inPosition} />;
  const mysteryPlace: TimelinePlace = (className) => (
    <MysteryCard player={active} pointed={pointed} className={className} />
  );

  const markAt = (index: number): TimelinePlace[] => {
    if (index === mysteryPosition) {
      return [mysteryPlace];
    }

    const thiefHere = thiefAt(index);

    return thiefHere ? [(className) => <StealCard thief={thiefHere} className={className} />] : [];
  };

  const turnPlaces: TimelinePlace[] = [
    ...timeline.flatMap((card, i): TimelinePlace[] => [
      ...markAt(i),
      (className) => <SongCard card={card} className={className} data-testid="tv-card" data-flip={`card-${i}`} />,
    ]),
    ...markAt(timeline.length),
  ];

  return (
    <main className={styles.main}>
      <section className={styles.left} ref={left} data-host-panel={hasHostPanel}>
        <PlayerBoard
          tab={<PlayerTab player={active} line={askState === null ? null : { kind: 'status', text: askState }} />}
          song={
            <TurnSong
              hostStep={turnStep}
              clock={clock}
              steal={steal}
              answerMode={answerMode}
              size={low ? 'md' : 'lg'}
            />
          }
        >
          {positionClickable ? (
            <div className={styles.timeline} data-testid="tv-timeline" data-size={size}>
              {timeline.map((card, i) => (
                <div key={i} className={styles.pair}>
                  {i === mysteryPosition ? mystery : positionAt(i)}
                  <SongCard card={card} size={size} data-testid="tv-card" data-flip={`card-${i}`} />
                </div>
              ))}
              {mysteryPosition === timeline.length ? mystery : positionAt(timeline.length)}
            </div>
          ) : (
            <TvTimeline
              places={turnPlaces}
              focusPlace={mysteryPosition === null ? null : turnPlaces.indexOf(mysteryPlace)}
              reveal={
                mysteryPosition === null ? undefined : { places: timeline.length + 1, focusPlace: mysteryPosition }
              }
              data-testid="tv-timeline"
            />
          )}
        </PlayerBoard>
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
