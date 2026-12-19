import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import type { ClockView, PublicPlayer } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { positionBounds } from '../shared/timeline';
import { useAction } from '../shared/useAction';
import { useCountdown } from '../shared/useCountdown';
import { Button } from '../ui/Button';
import { ClockRing } from '../ui/ClockRing';
import { Icon } from '../ui/Icon';
import { PositionButton } from '../ui/PositionButton';
import { SayScreen, TypeScreen } from './AnswerStepScreen';
import { AskScreen } from './AskScreen';
import { AskStepScreen } from './AskStepScreen';
import { clearDraft } from './draft';
import { gameScreen, type GameScreen, type GameView } from './gameScreen';
import { InfoScreen } from './InfoScreen';
import { MeBar } from './MeBar';
import styles from './PhoneGame.module.css';
import { sendPlayerAction } from './playerActions';
import { ResultScreen } from './ResultScreen';
import { useSpend } from './SpendActions';
import { StealDone, OtherSteals, OwnSteal, StealPassed } from './StealInfo';
import { StealOffer } from './StealOffer';
import { ThiefSelection } from './ThiefSelection';
import { CardRow } from './Timeline';
import { TimelineSheet } from './TimelineSheet';
import { WaitScreen } from './WaitScreen';

export type PhoneGameView = GameView;

const SelectionHead = ({ t, clock }: { t: Dictionary; clock: ClockView | null }): ReactNode => (
  <div className={styles.selectionHead} data-testid="my-turn">
    <div className={styles.selectionText}>
      <h1 className={styles.selectionTitle}>{t.whereFitsSong}</h1>
      <span className={styles.selectionSub}>{t.selectionSub}</span>
    </div>
    {clock && <SelectionRing clock={clock} />}
  </div>
);

const SelectionRing = ({ clock }: { clock: ClockView }): ReactNode => (
  <ClockRing
    size="sm"
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    data-testid="selection-clock"
    data-frozen={clock.frozen}
  />
);

const SelectionTimeline = ({
  t,
  me,
  playerKey,
  paused,
  selection,
  clock,
  skip,
}: {
  t: Dictionary;
  me: PublicPlayer;
  playerKey: string;
  paused: boolean;
  selection: number | null;
  clock: ClockView | null;
  skip: { enabled: boolean; onAsk: () => void; problem: ReactNode };
}): ReactNode => {
  const { timeline } = me;
  const [mySelection, setMySelection] = useState(selection);
  const selecting = useRef(0);
  const [selectProblem, setSelectProblem] = useState<GameProblem | null>(null);
  const confirming = useAction();
  const problem = confirming.problem ?? selectProblem;

  // The draft is keyed by Round and player only: a Selection again (Repeat turn, Omit song) means a new card.
  useEffect(clearDraft, []);

  useEffect(() => {
    if (!selecting.current) {
      setMySelection(selection);
    }
  }, [selection]);

  const select = (next: number): void => {
    setMySelection(next);
    setSelectProblem(null);
    confirming.clear();
    selecting.current += 1;
    void sendPlayerAction(playerKey, { name: 'select', position: next }).then((refused) => {
      selecting.current -= 1;
      setSelectProblem(refused);
    });
  };

  const confirm = (): void => {
    if (mySelection === null) {
      return;
    }

    setSelectProblem(null);
    void confirming.run(() => sendPlayerAction(playerKey, { name: 'confirm', position: mySelection }));
  };

  const positionButton = (index: number): ReactNode => {
    const bounds = positionBounds(timeline, index);
    const isSelection = mySelection === index;

    return (
      <PositionButton
        dir="h"
        state={isSelection ? 'selection' : 'idle'}
        fill
        aria-label={t.positionLabel(bounds)}
        data-testid={`position-${index}`}
        disabled={paused}
        onClick={() => select(index)}
      >
        {isSelection ? t.positionSelection(bounds) : t.positionHere}
      </PositionButton>
    );
  };

  return (
    <>
      <SelectionHead t={t} clock={clock} />
      <div role="group" aria-label={t.selectionGroup} className={styles.timeline} data-testid="selection-timeline">
        {timeline.map((card, i) => (
          <Fragment key={i}>
            {positionButton(i)}
            <CardRow card={card} />
          </Fragment>
        ))}
        {positionButton(timeline.length)}
      </div>
      <div className={styles.actions}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="confirm-selection-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        {skip.problem}
        <Button
          variant="primary"
          size="xl"
          full
          data-testid="confirm-selection"
          disabled={paused || mySelection === null || confirming.sending}
          onClick={confirm}
        >
          {t.confirmSelectionShort}
        </Button>
        <Button variant="ghost" size="md" full data-testid="skip" disabled={!skip.enabled} onClick={skip.onAsk}>
          {t.skip}
        </Button>
      </div>
    </>
  );
};

const URGENT = new Set<GameScreen>(['steal', 'thiefSelection', 'ask', 'say', 'type']);

export const PhoneGame = ({
  t,
  view,
  playerKey,
}: {
  t: Dictionary;
  view: PhoneGameView;
  playerKey: string;
}): ReactNode => {
  const { me, players, table } = view;
  const { turn } = table;
  const { steal, reveal } = turn;
  const active = players.find(({ id }) => id === turn.playerId);
  const spend = useSpend({
    t,
    playerKey,
    allowed: { skip: me.canSkipSong, trade: me.canTrade },
    turnKey: `${turn.playerId}:${turn.step}:${turn.confirmedSelection !== null}`,
    onSkipped: clearDraft,
  });
  const screen = gameScreen(view, spend.question);
  const [sheet, setSheet] = useState(false);
  const stealKey = `${table.round}-${turn.playerId}`;
  const [thiefSelection, setThiefSelection] = useState<{ key: string; position: number | null }>({
    key: stealKey,
    position: null,
  });
  const stealPosition = thiefSelection.key === stealKey ? thiefSelection.position : null;
  const opener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (URGENT.has(screen)) {
      setSheet(false);
    }
  }, [screen]);
  const notices = [
    table.turnSkip.includes(me.id) && (
      <span key="turn-skip" data-testid="turn-skip-banner">
        {t.turnSkipTitle}
      </span>
    ),
    table.tieBreak ? (
      <span key="phase" data-testid="phone-tie-break">
        {t.tieBreak()}
      </span>
    ) : (
      table.lastRound && (
        <span key="phase" data-testid="phone-last-round">
          {t.lastRound}
        </span>
      )
    ),
  ].filter(Boolean);

  const task = (): ReactNode => {
    switch (screen) {
      case 'paused':
        return (
          <InfoScreen
            role="status"
            data-testid="phone-paused"
            art={
              <span className={styles.pauseArt}>
                <Icon name="pause" size={44} strokeWidth={2.5} />
              </span>
            }
            title={t.pausedHead}
            sub={t.pausedLead}
          />
        );
      case 'exch':
        return (
          <AskScreen
            t={t}
            chip={t.tradeChip}
            title={t.tradeAsk}
            lead={t.tradeAskLead}
            busy={spend.sending}
            onNo={spend.cancel}
            onYes={() => spend.confirm('trade')}
          />
        );
      case 'wait':
        return active && <WaitScreen t={t} turn={turn} active={active} mode={view.answerMode} />;
      case 'skip':
        return (
          <AskScreen
            t={t}
            chip={t.skipChip}
            title={t.skipAsk}
            busy={spend.sending}
            onNo={spend.cancel}
            onYes={() => spend.confirm('skip')}
          />
        );
      case 'ask':
        return (
          <AskStepScreen
            t={t}
            playerKey={playerKey}
            mode={view.answerMode}
            answerMs={view.answerMs}
            clock={turn.clock}
          />
        );
      case 'selection':
        return (
          <SelectionTimeline
            t={t}
            me={me}
            playerKey={playerKey}
            paused={table.paused}
            selection={view.selection}
            clock={turn.clock}
            skip={{ enabled: spend.enabled.skip, onAsk: () => spend.ask('skip'), problem: spend.problem }}
          />
        );
      case 'say':

      case 'type': {
        if (turn.confirmedSelection === null) {
          return null;
        }

        const props = {
          t,
          playerKey,
          position: turn.confirmedSelection,
          turnKey: `${table.round}-${turn.playerId}`,
          clock: turn.clock,
        };

        return screen === 'say' ? <SayScreen {...props} /> : <TypeScreen {...props} tokens={me.tokens} />;
      }

      case 'good':
      case 'bad':
      case 'swin':
      case 'sbad':
      case 'reveal':
        return (
          reveal && active && <ResultScreen t={t} screen={screen} reveal={reveal} active={active} players={players} />
        );
      case 'steal':
        return (
          active &&
          steal && (
            <StealOffer
              t={t}
              playerKey={playerKey}
              canSteal={me.canSteal}
              active={active}
              confirmedSelection={turn.position ?? 0}
              steal={steal}
            />
          )
        );
      case 'passed':
        return active && <StealPassed t={t} active={active} />;
      case 'thiefSelection':
        return (
          active &&
          steal && (
            <ThiefSelection
              t={t}
              playerKey={playerKey}
              active={active}
              activeConfirmedSelection={turn.position ?? 0}
              steal={steal}
              clock={turn.clock}
              paused={table.paused}
              position={stealPosition}
              onPosition={(position) => setThiefSelection({ key: stealKey, position })}
            />
          )
        );
      case 'sdone':
        return (
          active && (
            <StealDone
              t={t}
              confirmedSelection={
                steal?.confirmedSelections.find(({ playerId }) => playerId === me.id)?.position ?? null
              }
              active={active}
            />
          )
        );
      case 'osteal':
        return (
          steal && <OtherSteals t={t} steal={steal} thief={players.find(({ id }) => id === steal.thief?.playerId)} />
        );
      case 'ownsteal':
        return <OwnSteal t={t} me={me} confirmedSelection={turn.position ?? 0} />;
    }
  };

  const trade = me.canTrade && screen !== 'exch';

  return (
    <section className={styles.game} data-testid="phone-game" data-screen={screen} data-led>
      <MeBar
        t={t}
        me={me}
        disabled={URGENT.has(screen)}
        onOpen={(button) => {
          opener.current = button;
          setSheet(true);
        }}
      />
      {notices.length > 0 && <p className={styles.notices}>{notices}</p>}
      {task()}
      {trade && (
        <div className={styles.actions}>
          {spend.problem}
          <Button
            variant="gold"
            size="xl"
            icon="arrow-right-left"
            full
            className={styles.trade}
            data-testid="trade"
            onClick={() => spend.ask('trade')}
          >
            {t.rowTradeTitle}
          </Button>
        </div>
      )}
      {sheet && !URGENT.has(screen) && (
        <TimelineSheet
          t={t}
          me={me}
          onClose={(closedByKeyboard) => {
            setSheet(false);

            if (closedByKeyboard) {
              opener.current?.focus();
            }
          }}
        />
      )}
    </section>
  );
};
