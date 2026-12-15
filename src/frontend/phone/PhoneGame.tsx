import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import type { ClockView, PublicPlayer } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { gapBounds } from '../shared/timeline';
import { useCountdown } from '../shared/useCountdown';
import { Button } from '../ui/Button';
import { GapSlot } from '../ui/GapSlot';
import { Icon } from '../ui/Icon';
import { TimerRing } from '../ui/TimerRing';
import { AskScreen } from './AskScreen';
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
import { SayScreen, TypeScreen } from './TitleAnswer';
import { TitleAsk } from './TitleAsk';
import { WaitScreen } from './WaitScreen';

const TOKEN_HEADER = 'X-Player-Token';

/** A player view of a running game. */
export type PhoneGameView = GameView;

/**
 * The top of the gap pick: the question, a line under it and a 52 px yellow ring of the running clock. The ring counts
 * down by itself, so only it re-renders.
 * @param props - Texts and the clock of my turn.
 * @returns the head.
 */
const PickHead = ({ t, clock }: { t: Dictionary; clock: ClockView | null }): ReactNode => (
  <div className={styles.pickHead} data-testid="my-turn">
    <div className={styles.pickText}>
      <h1 className={styles.pickTitle}>{t.whereFitsSong}</h1>
      <span className={styles.pickSub}>{t.pickGapSub}</span>
    </div>
    {clock && <PickRing clock={clock} />}
  </div>
);

/**
 * The ring of `PickHead`; a component of its own so the countdown re-renders only the ring.
 * @param props - The clock.
 * @returns the 52 px ring.
 */
const PickRing = ({ clock }: { clock: ClockView }): ReactNode => (
  <TimerRing
    size="sm"
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    data-testid="gap-clock"
    data-frozen={clock.frozen}
  />
);

/**
 * My turn, the gap pick (canvas `Phone-Mini-A-pick`): the question with the clock ring, the timeline with tappable
 * gaps, "Zatwierdź" and under it the quiet "Pomiń piosenkę · 1 żeton". A tap only selects a gap (the server keeps it
 * for a reload and for the timeout; the TV shows it as a dashed preview). "Zatwierdź" tells the server, and the ask step
 * starts. When the gap pick runs out with a gap selected, the server confirms it.
 * @param props - Texts, my seat and timeline, the gaps the server has for me, the clock, whether the host paused and
 * the skip (`useSpend`).
 * @returns the picker.
 */
const GapPicker = ({
  t,
  me,
  token,
  paused,
  selectedGap,
  clock,
  skip,
}: {
  t: Dictionary;
  me: PublicPlayer;
  token: string;
  paused: boolean;
  /** The gap I selected but have not confirmed, or null. */
  selectedGap: number | null;
  clock: ClockView | null;
  /** The skip line: whether I can pay, what a tap does and the refusal of the last skip. */
  skip: { enabled: boolean; onAsk: () => void; problem: ReactNode };
}): ReactNode => {
  const { timeline } = me;
  // Shown at once on a tap; the server's selection wins once no tap waits for its answer (a reload, an undo, a skip)
  const [selected, setSelected] = useState(selectedGap);
  const selecting = useRef(0);
  const [problem, setProblem] = useState<GameProblem | null>(null);

  useEffect(() => {
    if (!selecting.current) setSelected(selectedGap);
  }, [selectedGap]);

  /** The tap: only a selection. The server keeps it for a reload and for the timeout. */
  const select = (next: number): void => {
    setSelected(next);
    setProblem(null);
    selecting.current += 1;
    void postAction('/api/player/select', { gap: next }, { [TOKEN_HEADER]: token }).then((refused) => {
      selecting.current -= 1;
      setProblem(refused);
    });
  };
  /** "Zatwierdź": the server starts the ask step; on success the live view moves the phone on. */
  const confirm = (): void => {
    if (selected === null) return;
    setProblem(null);
    void postAction('/api/player/pick', { gap: selected }, { [TOKEN_HEADER]: token }).then(setProblem);
  };

  /** One gap button: a dashed "Tutaj" slot, or the white "? Tutaj, po 1992" pill when selected. */
  const gapButton = (index: number): ReactNode => {
    const bounds = gapBounds(timeline, index);
    const picked = selected === index;
    return (
      <GapSlot
        dir="h"
        state={picked ? 'picked' : 'idle'}
        fill
        aria-label={t.gapLabel(bounds)}
        data-testid={`gap-${index}`}
        disabled={paused}
        onClick={() => select(index)}
      >
        {picked ? t.gapPicked(bounds) : t.gapHere}
      </GapSlot>
    );
  };

  return (
    <>
      <PickHead t={t} clock={clock} />
      <div role="group" aria-label={t.pickGapGroup} className={styles.timeline} data-testid="gap-picker">
        {timeline.map((card, i) => (
          // The list only grows by one card per turn; the index is a stable enough key
          <Fragment key={i}>
            {gapButton(i)}
            <CardRow card={card} />
          </Fragment>
        ))}
        {gapButton(timeline.length)}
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

/** The screens where the open timeline sheet would cover what I must do in time ("Kradnę!", my steal pick, the ask and the title). */
const URGENT = new Set<GameScreen>(['steal', 'spick', 'ask', 'say', 'type']);

/**
 * The phone during the game, "Jedno zadanie" (docs/mockups/Phone-Mini.dc.html): "me" on top (a tap opens my timeline),
 * a line of notices (late join, tie-break, last round) and one task below. `gameScreen` picks the task; one case
 * below draws it. "Wymień 3 żetony na kartę" sits at the bottom whenever `canTrade` allows it.
 * @param props - Texts, the player view of a running game and my seat token.
 * @returns the screen.
 */
export const PhoneGame = ({ t, view, token }: { t: Dictionary; view: PhoneGameView; token: string }): ReactNode => {
  const { me, players, table } = view;
  const { turn } = table;
  const { steal, reveal } = turn;
  const active = players.find(({ id }) => id === turn.playerId);
  const spend = useSpend({
    t,
    token,
    tokens: me.tokens,
    paused: table.paused,
    // The skip question lives on the gap pick only: it closes when the gap is confirmed
    turnKey: `${turn.playerId}:${turn.step}:${turn.pickedGap !== null}`,
    onSkipped: clearDraft,
  });
  const screen = gameScreen(view, spend.question);
  const [sheet, setSheet] = useState(false);
  // The thief's selected gap lives here: a pause unmounts the task area, and the pick must survive it
  const stealKey = `${table.round}-${turn.playerId}`;
  const [stealPick, setStealPick] = useState<{ key: string; gap: number | null }>({ key: stealKey, gap: null });
  const stealGap = stealPick.key === stealKey ? stealPick.gap : null;
  const opener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (URGENT.has(screen)) setSheet(false);
  }, [screen]);
  const notices = [
    table.pending.includes(me.id) && (
      <span key="late" data-testid="late-banner">
        {t.lateTitle}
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

  /** The task of the screen. */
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
        return <TitleAsk t={t} token={token} mode={view.answerMode} titleMs={view.titleMs} clock={turn.clock} />;
      case 'pick':
        return (
          <GapPicker
            t={t}
            me={me}
            token={token}
            paused={table.paused}
            selectedGap={view.selectedGap}
            clock={turn.clock}
            skip={{ enabled: spend.enabled.skip, onAsk: () => spend.ask('skip'), problem: spend.problem }}
          />
        );
      case 'say':
      case 'type': {
        // `say` and `type` exist only while a gap is confirmed
        if (turn.pickedGap === null) return null;
        const props = { t, token, gap: turn.pickedGap, turnKey: `${table.round}-${turn.playerId}`, clock: turn.clock };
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
              token={token}
              tokens={me.tokens}
              active={active}
              lockedGap={turn.gap ?? 0}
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
              token={token}
              active={active}
              lockedGap={turn.gap ?? 0}
              steal={steal}
              clock={turn.clock}
              paused={table.paused}
              gap={stealGap}
              onGap={(gap) => setStealPick({ key: stealKey, gap })}
            />
          )
        );
      case 'sdone':
        return (
          active && (
            <StealDone
              t={t}
              pick={steal?.picks.find(({ playerId }) => playerId === me.id)?.gap ?? null}
              active={active}
            />
          )
        );
      case 'osteal':
        return (
          steal && <OtherSteals t={t} steal={steal} thief={players.find(({ id }) => id === steal.thief?.playerId)} />
        );
      case 'ownsteal':
        return <OwnSteal t={t} me={me} lockedGap={turn.gap ?? 0} />;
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
          onClose={(byKey) => {
            setSheet(false);
            // Safari does not focus a tapped button, so the dialog gives the focus to the page. Only a keyboard user
            // needs it back on the bar: after a tap a focus ring there would look like a bug
            if (byKey) opener.current?.focus();
          }}
        />
      )}
    </section>
  );
};
