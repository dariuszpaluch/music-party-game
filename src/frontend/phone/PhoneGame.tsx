import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import { SKIP_COST, type ClockView, type PublicPlayer } from '../../shared/game';
import { positionsOf } from '../../shared/positions';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { positionBounds } from '../shared/timeline';
import { useAction } from '../shared/useAction';
import { Button } from '../ui/Button';
import { ClockRing } from '../ui/ClockRing';
import { Icon } from '../ui/Icon';
import { PositionButton } from '../ui/PositionButton';
import { Tokens } from '../ui/Tokens';
import { SayScreen, TypeScreen } from './AnswerStepScreen';
import { AskScreen } from './AskScreen';
import { AskStepScreen } from './AskStepScreen';
import { clearDraft } from './draft';
import { gameScreen, type GameScreenKind, type GameView } from './gameScreen';
import { InfoScreen } from './InfoScreen';
import { MeBar } from './MeBar';
import styles from './PhoneGame.module.css';
import { PhoneHostSheet } from './PhoneHostSheet';
import { sendPlayerAction } from './playerActions';
import { ResultScreen } from './ResultScreen';
import { useSpend } from './SpendActions';
import { StealDone, OtherSteals, OwnSteal, StealPassed } from './StealInfo';
import { StealOffer } from './StealOffer';
import { ThiefSelection } from './ThiefSelection';
import { CardRow } from './Timeline';
import { TimelineSheet } from './TimelineSheet';
import { VerdictScreen } from './VerdictScreen';
import { WaitScreen } from './WaitScreen';

export type PhoneGameView = GameView;

const VERDICT_PROBLEM_MS = 7_000;

const SelectionHead = ({ t, clock }: { t: Dictionary; clock: ClockView | null }): ReactNode => (
  <div className={styles.selectionHead} data-testid="my-turn">
    <div className={styles.selectionText}>
      <h1 className={styles.selectionTitle}>{t.whereFitsSong}</h1>
      <span className={styles.selectionSub}>{t.selectionSub}</span>
    </div>
    {clock && <ClockRing size="sm" clock={clock} data-testid="selection-clock" data-frozen={clock.frozen} />}
  </div>
);

const SelectionTimeline = ({
  t,
  me,
  playerKey,
  selection,
  clock,
  skip,
}: {
  t: Dictionary;
  me: PublicPlayer;
  playerKey: string;
  selection: number | null;
  clock: ClockView | null;
  skip: { enabled: boolean; onAsk: () => void; problem: ReactNode };
}): ReactNode => {
  const { timeline } = me;
  const positions = positionsOf(timeline);
  const [mySelection, setMySelection] = useState(selection);
  const waitingTap = useRef<number | null>(null);
  const sendingTaps = useRef<Promise<void> | null>(null);
  const [selectProblem, setSelectProblem] = useState<GameProblem | null>(null);
  const confirming = useAction();
  const problem = confirming.problem ?? selectProblem;

  useEffect(() => {
    if (!sendingTaps.current) {
      setMySelection(selection);
    }
  }, [selection]);

  const sendTaps = async (): Promise<void> => {
    while (waitingTap.current !== null) {
      const position = waitingTap.current;
      waitingTap.current = null;
      setSelectProblem(await sendPlayerAction(playerKey, { name: 'select', position }));
    }

    sendingTaps.current = null;
  };

  const select = (next: number): void => {
    setMySelection(next);
    setSelectProblem(null);
    confirming.clear();
    waitingTap.current = next;
    sendingTaps.current ??= sendTaps();
  };

  const confirm = (): void => {
    if (mySelection === null) {
      return;
    }

    setSelectProblem(null);
    void confirming.run(async () => {
      if (sendingTaps.current) {
        await sendingTaps.current;
      }

      return sendPlayerAction(playerKey, { name: 'confirm', position: mySelection });
    });
  };

  const positionButton = (index: number): ReactNode => {
    if (!positions.includes(index)) {
      return null;
    }

    const bounds = positionBounds(timeline, index);
    const isSelection = mySelection === index;

    return (
      <PositionButton
        dir="h"
        state={isSelection ? 'selection' : 'idle'}
        fill
        aria-label={t.positionLabel(bounds)}
        data-testid={`position-${index}`}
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
        <div className={styles.confirmRow}>
          <Button
            variant="secondary"
            size="xl"
            full
            className={styles.skip}
            aria-label={t.skipButtonLabel}
            data-testid="skip"
            disabled={!skip.enabled}
            onClick={skip.onAsk}
          >
            <span className={styles.skipText}>
              {t.skip}
              <Tokens count={SKIP_COST} max={SKIP_COST} size="md" lang={t.lang} />
            </span>
          </Button>
          <Button
            variant="primary"
            size="xl"
            full
            data-testid="confirm-selection"
            disabled={mySelection === null || confirming.sending}
            onClick={confirm}
          >
            {t.confirmSelectionShort}
          </Button>
        </div>
      </div>
    </>
  );
};

const URGENT = new Set<GameScreenKind | undefined>(['steal', 'thiefSelection', 'ask', 'say', 'type']);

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
  const spend = useSpend({
    t,
    playerKey,
    allowed: { skip: me.canSkipSong, trade: me.canTrade },
    turnKey: `${turn.playerId}:${turn.step}:${turn.confirmedSelection !== null}`,
    onSkipped: clearDraft,
  });
  const screen = gameScreen(view, spend.question);
  const kind = screen?.kind;
  const judging = useAction();
  const { clear: clearVerdictProblem } = judging;
  const isVerdictProblemLeft = judging.problem !== null && kind !== 'verdict';
  const [sheet, setSheet] = useState(false);
  const [isPhoneHostSheetOpen, setIsPhoneHostSheetOpen] = useState(false);

  if (isPhoneHostSheetOpen && !view.phoneHost) {
    setIsPhoneHostSheetOpen(false);
  }

  const stealKey = `${turn.cardKey}-${turn.position}`;
  const [thiefSelection, setThiefSelection] = useState<{ key: string; position: number | null }>({
    key: stealKey,
    position: null,
  });
  const stealPosition = thiefSelection.key === stealKey ? thiefSelection.position : null;
  const acceptedSteals = turn.steal?.confirmedSelections ?? turn.reveal?.steals ?? [];
  const isMyStealAccepted = acceptedSteals.some(({ playerId }) => playerId === me.id);

  if (isMyStealAccepted && stealPosition !== null) {
    setThiefSelection({ key: stealKey, position: null });
  }

  useEffect(() => {
    if (!isVerdictProblemLeft) {
      return undefined;
    }

    const timer = setTimeout(clearVerdictProblem, VERDICT_PROBLEM_MS);

    return () => clearTimeout(timer);
  }, [isVerdictProblemLeft, clearVerdictProblem]);
  const opener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (URGENT.has(kind)) {
      setSheet(false);
    }
  }, [kind]);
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
    if (!screen) {
      return null;
    }

    switch (screen.kind) {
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
      case 'trade':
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
        return <WaitScreen t={t} turn={turn} active={screen.active} mode={view.answerMode} />;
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
            clock={screen.clock}
          />
        );
      case 'selection':
        return (
          <SelectionTimeline
            t={t}
            me={me}
            playerKey={playerKey}
            selection={view.selection}
            clock={screen.clock}
            skip={{ enabled: spend.enabled.skip, onAsk: () => spend.ask('skip'), problem: spend.problem }}
          />
        );
      case 'say':

      case 'type': {
        const props = { t, playerKey, position: screen.position, cardKey: screen.cardKey, clock: screen.clock };

        return screen.kind === 'say' ? <SayScreen {...props} /> : <TypeScreen {...props} tokens={me.tokens} />;
      }

      case 'good':
      case 'bad':
      case 'stealWon':
      case 'stealLost':
      case 'reveal':
        return (
          <ResultScreen t={t} screen={screen.kind} reveal={screen.reveal} active={screen.active} players={players} />
        );
      case 'verdict':
        return (
          <VerdictScreen
            t={t}
            playerKey={playerKey}
            reveal={screen.reveal}
            active={screen.active}
            isOwnTurn={screen.active.id === me.id}
            judging={judging}
          />
        );
      case 'steal':
        return (
          <StealOffer
            t={t}
            playerKey={playerKey}
            canSteal={me.canSteal}
            active={screen.active}
            confirmedSelection={screen.activeConfirmedSelection}
            steal={screen.steal}
          />
        );
      case 'passed':
        return <StealPassed t={t} active={screen.active} />;
      case 'thiefSelection':
        return (
          <ThiefSelection
            t={t}
            playerKey={playerKey}
            active={screen.active}
            activeConfirmedSelection={screen.activeConfirmedSelection}
            steal={screen.steal}
            clock={screen.clock}
            position={stealPosition}
            onPosition={(position) => setThiefSelection({ key: stealKey, position })}
          />
        );
      case 'stealDone':
        return <StealDone t={t} confirmedSelection={screen.confirmedSelection} active={screen.active} />;
      case 'otherThief':
        return <OtherSteals t={t} steal={screen.steal} thief={screen.thief} />;
      case 'ownSteal':
        return <OwnSteal t={t} me={me} confirmedSelection={screen.confirmedSelection} />;
    }
  };

  const showsTrade = me.canTrade && kind !== 'trade';

  return (
    <section className={styles.game} data-testid="phone-game" data-screen={kind} data-led>
      <div className={styles.head}>
        <MeBar
          t={t}
          me={me}
          disabled={URGENT.has(kind)}
          onOpen={(button) => {
            opener.current = button;
            setSheet(true);
          }}
        />
        {view.phoneHost && (
          <Button
            variant="tonal"
            size="sm"
            icon="grid-3x3"
            data-testid="host-sheet-open"
            onClick={() => setIsPhoneHostSheetOpen(true)}
          >
            {t.hostSheet}
          </Button>
        )}
      </div>
      {notices.length > 0 && <p className={styles.notices}>{notices}</p>}
      {judging.problem && isVerdictProblemLeft && (
        <p className={styles.problem} role="alert" data-testid="verdict-problem">
          {t.gameErrors[judging.problem]}
        </p>
      )}
      {task()}
      {showsTrade && (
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
      {isPhoneHostSheetOpen && view.phoneHost && (
        <PhoneHostSheet
          t={t}
          table={table}
          players={players}
          sheetView={view.phoneHost}
          playerKey={playerKey}
          isJudging={judging.sending}
          onClose={() => setIsPhoneHostSheetOpen(false)}
        />
      )}
      {sheet && !URGENT.has(kind) && (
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
