import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { PlayingPlayerView } from '../../shared/game';
import { HostControlsContext, hostedGameOf, type HostControls } from '../hostControls/hostControls';
import { useHostActionsFor } from '../hostControls/useHostActions';
import type { Dictionary } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { clearDraft } from './draft';
import { gameScreen, type GameScreenKind } from './gameScreen';
import { PhoneHostButton } from './host/PhoneHostButton';
import { VerdictScreen } from './host/VerdictScreen';
import { InfoScreen } from './InfoScreen';
import { MeBar } from './MeBar';
import styles from './PhoneGame.module.css';
import { ResultScreen } from './result/ResultScreen';
import { OtherSteals } from './steal/OtherSteals';
import { OwnSteal } from './steal/OwnSteal';
import { StealDone } from './steal/StealDone';
import { StealOffer } from './steal/StealOffer';
import { StealPassed } from './steal/StealPassed';
import { ThiefSelection } from './steal/ThiefSelection';
import { TimelineSheet } from './TimelineSheet';
import { AskScreen } from './turn/AskScreen';
import { AskStepScreen } from './turn/AskStepScreen';
import { SayScreen } from './turn/SayScreen';
import { SelectionTimeline } from './turn/SelectionTimeline';
import { useSpend } from './turn/SpendActions';
import { TypeScreen } from './turn/TypeScreen';
import { WaitScreen } from './turn/WaitScreen';
import { usePlayerKey } from './usePlayerActions';

const VERDICT_PROBLEM_MS = 7_000;

const URGENT = new Set<GameScreenKind | undefined>(['steal', 'thiefSelection', 'ask', 'say', 'type']);

export const PhoneGame = ({ t, view }: { t: Dictionary; view: PlayingPlayerView }): ReactNode => {
  const playerKey = usePlayerKey();
  const { me, players, table, phoneHost } = view;
  const { turn } = table;
  const spend = useSpend({
    t,
    allowed: { skip: me.canSkipSong, trade: me.canTrade },
    turnKey: `${turn.playerId}:${turn.step}:${turn.confirmedSelection !== null}`,
    onSkipped: clearDraft,
  });
  const screen = gameScreen(view, spend.question);
  const kind = screen?.kind;
  const hostControls: HostControls = {
    t,
    sender: 'phoneHost',
    playerKey,
    game: phoneHost && hostedGameOf(phoneHost, table),
  };
  const hostActions = useHostActionsFor(hostControls);
  const { problem: verdictProblem, clearProblem: clearVerdictProblem } = hostActions;
  const isVerdictProblemLeft = verdictProblem !== null && kind !== 'verdict';
  const [sheet, setSheet] = useState(false);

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
        return <AskStepScreen t={t} mode={view.answerMode} answerMs={view.answerMs} clock={screen.clock} />;
      case 'selection':
        return (
          <SelectionTimeline
            key={turn.cardKey}
            t={t}
            view={view}
            clock={screen.clock}
            skip={{ enabled: spend.enabled.skip, onAsk: () => spend.ask('skip'), problem: spend.problem }}
          />
        );
      case 'say':

      case 'type': {
        const props = { t, position: screen.position, cardKey: screen.cardKey, clock: screen.clock };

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
            reveal={screen.reveal}
            active={screen.active}
            isOwnTurn={screen.active.id === me.id}
            hostActions={hostActions}
          />
        );
      case 'steal':
        return (
          <StealOffer
            t={t}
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
            key={`${turn.cardKey}-${turn.position}`}
            t={t}
            view={view}
            active={screen.active}
            activeConfirmedSelection={screen.activeConfirmedSelection}
            steal={screen.steal}
            clock={screen.clock}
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

  const closeSheet = (closedByKeyboard: boolean): void => {
    setSheet(false);

    if (closedByKeyboard) {
      opener.current?.focus();
    }
  };

  const showsTrade = me.canTrade && kind !== 'trade';

  return (
    <HostControlsContext.Provider value={phoneHost && hostControls}>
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
          {phoneHost && (
            <PhoneHostButton table={table} players={players} sheetView={phoneHost} isJudging={hostActions.isJudging} />
          )}
        </div>
        {notices.length > 0 && <p className={styles.notices}>{notices}</p>}
        {verdictProblem && isVerdictProblemLeft && (
          <p className={styles.problem} role="alert" data-testid="verdict-problem">
            {t.gameErrors[verdictProblem]}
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
        {sheet && !URGENT.has(kind) && <TimelineSheet t={t} me={me} onClose={closeSheet} />}
      </section>
    </HostControlsContext.Provider>
  );
};
