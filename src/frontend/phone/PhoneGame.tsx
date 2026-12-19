import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import type { ClockView, PublicPlayer } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { positionBounds } from '../shared/timeline';
import { useCountdown } from '../shared/useCountdown';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { PositionButton } from '../ui/PositionButton';
import { TimerRing } from '../ui/TimerRing';
import { SayScreen, TypeScreen } from './AnswerStepScreen';
import { AskScreen } from './AskScreen';
import { AskStepScreen } from './AskStepScreen';
import { clearDraft } from './draft';
import { canTrade, gameScreen, type GameScreen, type GameView } from './gameScreen';
import { InfoScreen } from './InfoScreen';
import { MeBar } from './MeBar';
import styles from './PhoneGame.module.css';
import { ResultScreen } from './ResultScreen';
import { useSpend } from './SpendActions';
import { StealDone, OtherSteals, OwnSteal, StealPassed } from './StealInfo';
import { StealOffer } from './StealOffer';
import { StealPick } from './StealPick';
import { CardRow } from './Timeline';
import { TimelineSheet } from './TimelineSheet';
import { WaitScreen } from './WaitScreen';

const PLAYER_KEY_HEADER = 'X-Player-Key';

export type PhoneGameView = GameView;

const PickHead = ({ t, clock }: { t: Dictionary; clock: ClockView | null }): ReactNode => (
  <div className={styles.pickHead} data-testid="my-turn">
    <div className={styles.pickText}>
      <h1 className={styles.pickTitle}>{t.whereFitsSong}</h1>
      <span className={styles.pickSub}>{t.pickGapSub}</span>
    </div>
    {clock && <PickRing clock={clock} />}
  </div>
);

const PickRing = ({ clock }: { clock: ClockView }): ReactNode => (
  <TimerRing
    size="sm"
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    data-testid="gap-clock"
    data-frozen={clock.frozen}
  />
);

const PositionPicker = ({
  t,
  me,
  playerKey,
  paused,
  selectedGap,
  clock,
  skip,
}: {
  t: Dictionary;
  me: PublicPlayer;
  playerKey: string;
  paused: boolean;
  selectedGap: number | null;
  clock: ClockView | null;
  skip: { enabled: boolean; onAsk: () => void; problem: ReactNode };
}): ReactNode => {
  const { timeline } = me;
  const [selected, setSelected] = useState(selectedGap);
  const selecting = useRef(0);
  const [problem, setProblem] = useState<GameProblem | null>(null);

  useEffect(() => {
    if (!selecting.current) {
      setSelected(selectedGap);
    }
  }, [selectedGap]);

  const select = (next: number): void => {
    setSelected(next);
    setProblem(null);
    selecting.current += 1;
    void postAction('/api/player/select', { position: next }, { [PLAYER_KEY_HEADER]: playerKey }).then((refused) => {
      selecting.current -= 1;
      setProblem(refused);
    });
  };

  const confirm = (): void => {
    if (selected === null) {
      return;
    }

    setProblem(null);
    void postAction('/api/player/pick', { position: selected }, { [PLAYER_KEY_HEADER]: playerKey }).then(setProblem);
  };

  const positionButton = (index: number): ReactNode => {
    const bounds = positionBounds(timeline, index);
    const picked = selected === index;

    return (
      <PositionButton
        dir="h"
        state={picked ? 'picked' : 'idle'}
        fill
        aria-label={t.positionLabel(bounds)}
        data-testid={`position-${index}`}
        disabled={paused}
        onClick={() => select(index)}
      >
        {picked ? t.positionPicked(bounds) : t.positionHere}
      </PositionButton>
    );
  };

  return (
    <>
      <PickHead t={t} clock={clock} />
      <div role="group" aria-label={t.pickGapGroup} className={styles.timeline} data-testid="position-picker">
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
          <p className={styles.problem} role="alert" data-testid="lock-in-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        {skip.problem}
        <Button
          variant="primary"
          size="xl"
          full
          data-testid="gap-confirm"
          disabled={paused || selected === null}
          onClick={confirm}
        >
          {t.confirmGapShort}
        </Button>
        <Button variant="ghost" size="md" full data-testid="skip" disabled={!skip.enabled} onClick={skip.onAsk}>
          {t.skip}
        </Button>
      </div>
    </>
  );
};

const URGENT = new Set<GameScreen>(['steal', 'spick', 'ask', 'say', 'type']);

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
    tokens: me.tokens,
    paused: table.paused,
    turnKey: `${turn.playerId}:${turn.step}:${turn.pickedGap !== null}`,
    onSkipped: clearDraft,
  });
  const screen = gameScreen(view, spend.question);
  const [sheet, setSheet] = useState(false);
  const stealKey = `${table.round}-${turn.playerId}`;
  const [stealPick, setStealPick] = useState<{ key: string; position: number | null }>({
    key: stealKey,
    position: null,
  });
  const stealPosition = stealPick.key === stealKey ? stealPick.position : null;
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
      case 'pick':
        return (
          <PositionPicker
            t={t}
            me={me}
            playerKey={playerKey}
            paused={table.paused}
            selectedGap={view.selectedGap}
            clock={turn.clock}
            skip={{ enabled: spend.enabled.skip, onAsk: () => spend.ask('skip'), problem: spend.problem }}
          />
        );
      case 'say':

      case 'type': {
        if (turn.pickedGap === null) {
          return null;
        }

        const props = {
          t,
          playerKey,
          position: turn.pickedGap,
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
              tokens={me.tokens}
              active={active}
              lockedGap={turn.position ?? 0}
              steal={steal}
            />
          )
        );
      case 'passed':
        return active && <StealPassed t={t} active={active} />;
      case 'spick':
        return (
          active &&
          steal && (
            <StealPick
              t={t}
              playerKey={playerKey}
              active={active}
              lockedGap={turn.position ?? 0}
              steal={steal}
              clock={turn.clock}
              paused={table.paused}
              position={stealPosition}
              onPosition={(position) => setStealPick({ key: stealKey, position })}
            />
          )
        );
      case 'sdone':
        return (
          active && (
            <StealDone
              t={t}
              pick={steal?.picks.find(({ playerId }) => playerId === me.id)?.position ?? null}
              active={active}
            />
          )
        );
      case 'osteal':
        return (
          steal && <OtherSteals t={t} steal={steal} thief={players.find(({ id }) => id === steal.thief?.playerId)} />
        );
      case 'ownsteal':
        return <OwnSteal t={t} me={me} lockedGap={turn.position ?? 0} />;
    }
  };

  const trade = canTrade(view) && screen !== 'exch';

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
