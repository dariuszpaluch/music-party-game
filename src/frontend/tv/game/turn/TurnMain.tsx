import { useRef, useState, type ReactNode } from 'react';

import type {
  AnswerMode,
  AskStep,
  PlacingTurnView,
  PlayerWithSpends,
  PublicPlayer,
  StealingTurnView,
  TableView,
  TvPlayer,
} from '../../../../shared/game';
import type { Dictionary } from '../../../shared/i18n';
import { SongCard } from '../../../ui/SongCard';
import { useMediaQuery } from '../../../ui/useMediaQuery';
import { useTvText } from '../../tvLang';
import { PlayerBoard } from '../PlayerBoard';
import { PlayerList, type RowActionProps } from '../PlayerList';
import { PlayerTab } from '../PlayerTab';
import { timelineRowsOf } from '../timelineRows';
import { TvTimeline, type ThiefPlace, type TimelinePlace } from '../TvTimeline';
import { useScreenSize } from '../useScreenSize';
import { HostPlayPanel, hostStepOf, type HostPlay } from './HostPlayPanel';
import { HostTimeline } from './HostTimeline';
import { MysteryCard } from './MysteryCard';
import { ThiefPlaceContent } from './ThiefPlaceContent';
import styles from './TurnMain.module.css';
import { TurnSong } from './TurnSong';
import { useFlip } from './useFlip';

const MS_PER_S = 1_000;
const LOW_SCREEN = '(max-height: 780px)';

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

/** Its own component: a new screen size renders only the Timeline, so `useFlip` of `TurnMain` moves no card. */
const TurnTimeline = ({
  places,
  focusPlace,
  thief,
}: {
  places: TimelinePlace[];
  focusPlace: number | null;
  thief?: ThiefPlace;
}): ReactNode => {
  const rows = timelineRowsOf({
    places: places.length,
    screen: useScreenSize(),
    focusPlace,
    thiefPlace: thief?.before,
  });

  return <TvTimeline places={places} rows={rows} focusPlace={focusPlace} thief={thief} data-testid="tv-timeline" />;
};

export const TurnMain = ({
  active,
  turn,
  players,
  table,
  nextId,
  answerMode = 'type',
  hostPlay,
  rowActions,
  onPodiumEntered,
}: {
  active: PublicPlayer;
  turn: PlacingTurnView | StealingTurnView;
  players: TvPlayer[];
  table: TableView;
  nextId: string | undefined;
  answerMode?: AnswerMode;
  hostPlay?: HostPlay;
  rowActions?: (player: PlayerWithSpends) => RowActionProps;
  onPodiumEntered?: () => void;
}): ReactNode => {
  const t = useTvText();
  const { position, confirmedSelection, selection, steal, clock, ask } = turn;
  const { timeline } = active;
  const [hostSelection, setHostSelection] = useState<number | null>(null);
  const low = useMediaQuery(LOW_SCREEN);
  const step = hostPlay && hostStepOf(turn);
  const isPhoneless = !active.phone;
  const turnStep = isPhoneless ? step : undefined;
  const answering = answerMode === 'voice' ? t.sayingTv(active.name) : t.typingTitleTv(active.name);
  const askState = askStateOf(t, { ask, name: active.name, answering, isStealing: turn.step === 'stealing' });
  const hostSelects = turnStep === 'place' || turnStep === 'answerStep';
  const thief = steal?.thief;
  const hostSelectsForThief =
    step === 'steal' && thief?.selecting && players.find(({ id }) => id === thief.playerId)?.phone === false;
  const confirmedPosition = position ?? confirmedSelection;
  const shownPosition = confirmedPosition ?? (turnStep === 'place' ? hostSelection : null);
  const mysteryPosition = hostSelects ? null : (confirmedPosition ?? selection);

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
  const positionClickable = hostSelects || hostSelectsForThief;
  const hasHostPanel = !!(hostPlay && turnStep);
  const thiefPlayer = players.find(({ id }) => id === thief?.playerId);
  const confirmedSteal = steal?.confirmedSelections.find(({ playerId }) => playerId === thief?.playerId);
  const stealPosition = confirmedSteal?.position ?? thief?.selection ?? null;

  const left = useRef<HTMLElement>(null);
  useFlip(left);

  const mysteryPlace: TimelinePlace = (className) => (
    <MysteryCard player={active} state={confirmedPosition === null ? 'selection' : 'confirmed'} className={className} />
  );

  const cardPlaces = timeline.map((card, i): TimelinePlace => (className) => (
    <SongCard card={card} className={className} data-testid="tv-card" data-flip={`card-${i}`} />
  ));
  const turnPlaces =
    mysteryPosition === null
      ? cardPlaces
      : [...cardPlaces.slice(0, mysteryPosition), mysteryPlace, ...cardPlaces.slice(mysteryPosition)];
  const isMysteryBeforeThief = mysteryPosition !== null && stealPosition !== null && mysteryPosition < stealPosition;
  const thiefPlace: ThiefPlace | undefined =
    thiefPlayer && stealPosition !== null
      ? {
          before: stealPosition + (isMysteryBeforeThief ? 1 : 0),
          content: <ThiefPlaceContent thief={thiefPlayer} state={confirmedSteal ? 'confirmed' : 'selection'} />,
        }
      : undefined;

  return (
    <main className={styles.main}>
      <section className={styles.left} ref={left} data-host-turn={isPhoneless} data-host-panel={hasHostPanel}>
        <PlayerBoard
          tab={<PlayerTab player={active} line={askState === null ? null : { kind: 'status', text: askState }} />}
          song={
            <TurnSong
              hostStep={turnStep}
              turn={turn}
              thiefName={confirmedSteal && thiefPlayer?.name}
              answerMode={answerMode}
              size={low ? 'md' : 'lg'}
            />
          }
        >
          {hostPlay && step && positionClickable ? (
            <HostTimeline
              active={active}
              step={step}
              position={shownPosition}
              disabled={hostPlay.sending || !hostPlay.can[positionAction]}
              onSelect={clickPosition}
            />
          ) : (
            <TurnTimeline places={turnPlaces} focusPlace={mysteryPosition} thief={thiefPlace} />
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
