import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import type { AnswerMode, AnswerView, ClockView, PublicPlayer, RevealView } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { rightGapBounds } from '../shared/reveal';
import { gapBounds } from '../shared/timeline';
import { useCountdown } from '../shared/useCountdown';
import { Button } from '../ui/Button';
import { GapSlot } from '../ui/GapSlot';
import { Icon } from '../ui/Icon';
import { NeonSign } from '../ui/NeonSign';
import { TimerRing } from '../ui/TimerRing';
import { Tokens } from '../ui/Tokens';
import { AskScreen } from './AskScreen';
import { clearDraft, loadDraft, saveDraft } from './draft';
import { canTrade, gameScreen, type GameScreen, type GameView } from './gameScreen';
import { InfoScreen } from './InfoScreen';
import { MeBar } from './MeBar';
import styles from './PhoneGame.module.css';
import { PhoneTiles } from './PhoneTiles';
import { useSpend } from './SpendActions';
import { StealDone, OtherSteals, OwnSteal, StealPassed } from './StealInfo';
import { StealOffer } from './StealOffer';
import { StealPick } from './StealPick';
import { CardRow, Timeline } from './Timeline';
import { TimelineSheet } from './TimelineSheet';
import { TitleAsk } from './TitleAsk';
import { TitleSheet } from './TitleSheet';
import { WaitScreen } from './WaitScreen';
import { watchRevealParts } from './WatchReveal';

const TOKEN_HEADER = 'X-Player-Token';
/** Font size of the TRAFIONE! and PUDŁO signs: the longest word fits the banner text at 320 px. */
const SIGN_SIZE = 24;

/** A player view of a running game. */
export type PhoneGameView = GameView;

/**
 * The top of my turn: the question, a line under it and a 52 px ring of the running clock (the gap pick, yellow; the
 * title step, blue, when the sheet is closed). The ring counts down by itself, so only it re-renders.
 * @param props - Texts and the clock of my turn.
 * @returns the head.
 */
const PickHead = ({ t, clock }: { t: Dictionary; clock: ClockView | null }): ReactNode => {
  const title = clock?.name === 'title';
  return (
    <div className={styles.pickHead} data-testid="my-turn">
      <div className={styles.pickText}>
        <h1 className={styles.pickTitle}>{t.whereFitsSong}</h1>
        <span className={styles.pickSub}>{title ? t.titleTime : t.pickGapSub}</span>
      </div>
      {clock && <PickRing clock={clock} tone={title ? 'title' : 'turn'} />}
    </div>
  );
};

/**
 * The ring of `PickHead`; a component of its own so the countdown re-renders only the ring.
 * @param props - The clock and the ring colour.
 * @returns the 52 px ring.
 */
const PickRing = ({ clock, tone }: { clock: ClockView; tone: 'turn' | 'title' }): ReactNode => (
  <TimerRing
    size="sm"
    tone={tone}
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    data-testid={tone === 'title' ? 'title-clock' : 'gap-clock'}
    data-frozen={clock.frozen}
  />
);

/**
 * My turn, the gap pick (canvas `Phone-Mini-A-pick`): the question with the clock ring, the timeline with tappable
 * gaps, "Zatwierdź" and under it the quiet "Pomiń piosenkę · 1 żeton". A tap only selects a gap (the server keeps it
 * for a reload and for the timeout; the TV shows it as a dashed preview). "Zatwierdź" tells the server (the title step starts) and opens the sheet
 * with the title and artist fields and "Zatwierdź" (`TitleSheet`). When the gap pick runs out with a gap selected, the
 * server confirms it and the sheet opens by itself. The picked gap and the title clock live on the server, so a reload
 * or an undo brings the sheet back.
 * @param props - Texts, my seat and timeline, the gaps the server has for me, the clock, whether the host paused and
 * the skip (`useSpend`).
 * @returns the picker and the sheet.
 */
const GapPicker = ({
  t,
  me,
  token,
  paused,
  turnKey,
  pickedGap,
  selectedGap,
  clock,
  answerMode,
  skip,
}: {
  t: Dictionary;
  me: PublicPlayer;
  token: string;
  paused: boolean;
  /** Names the turn for the draft that survives a reload. */
  turnKey: string;
  /** The gap I confirmed (the title step), or null. */
  pickedGap: number | null;
  /** The gap I selected but have not confirmed, or null. */
  selectedGap: number | null;
  clock: ClockView | null;
  /** The host's default of "Tytuł na telefonie": the tab the sheet opens on. */
  answerMode: AnswerMode;
  /** The skip line: whether I can pay, what a tap does and the refusal of the last skip. */
  skip: { enabled: boolean; onAsk: () => void; problem: ReactNode };
}): ReactNode => {
  const { timeline, tokens } = me;
  const [draft] = useState(() => loadDraft(turnKey));
  const [open, setOpen] = useState(pickedGap !== null);
  // Shown at once on a tap; the server's selection wins once no tap waits for its answer (a reload, an undo, a skip)
  const [selected, setSelected] = useState(selectedGap);
  const selecting = useRef(0);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const [title, setTitle] = useState(draft.title);
  const [artist, setArtist] = useState(draft.artist);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);

  useEffect(() => saveDraft(turnKey, { title, artist }), [turnKey, title, artist]);
  useEffect(() => {
    if (!selecting.current) setSelected(selectedGap);
  }, [selectedGap]);
  // A gap the server confirmed (my "Zatwierdź", or the gap-pick timeout took my selection) opens the sheet
  useEffect(() => {
    if (pickedGap !== null) setOpen(true);
  }, [pickedGap]);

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
  /** "Zatwierdź": the sheet opens at once, the server starts the title step (or changes the gap). */
  const confirm = (): void => {
    if (selected === null) return;
    setOpen(true);
    setProblem(null);
    void postAction('/api/player/pick', { gap: selected }, { [TOKEN_HEADER]: token }).then((refused) => {
      if (!refused) return;
      setOpen(false);
      setProblem(refused);
    });
  };
  const lockIn = (): void => {
    if (pickedGap === null || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    clearDraft();
    // On success the live view moves the phone to the result, so only a refusal needs handling here
    void postAction(
      '/api/player/lock-in',
      { gap: pickedGap, title, artist, mode: answerMode },
      { [TOKEN_HEADER]: token },
    ).then((refused) => {
      // "Not your turn" for a picker that still shows my turn means the live view is a moment behind: it moves on by itself
      setProblem(refused === 'not-your-turn' ? null : refused);
      // A refused lock-in leaves the turn open: the draft is still needed
      if (refused) saveDraft(turnKey, { title, artist });
      inFlight.current = false;
      setSending(false);
    });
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
        {problem && !open && (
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
        {/* No skip once the gap is confirmed: the title step has none */}
        {pickedGap === null && (
          <Button variant="ghost" size="md" full data-testid="skip" disabled={!skip.enabled} onClick={skip.onAsk}>
            {t.skip}
          </Button>
        )}
      </div>
      {open && pickedGap !== null && (
        <TitleSheet
          t={t}
          timeline={timeline}
          gap={pickedGap}
          clock={clock}
          avatar={me.avatar}
          name={me.name}
          color={me.color}
          tokens={tokens}
          mode={answerMode}
          title={title}
          artist={artist}
          onTitle={setTitle}
          onArtist={setArtist}
          locked={sending || paused}
          sending={sending}
          problem={problem && t.gameErrors[problem]}
          onBack={() => setOpen(false)}
          onLockIn={lockIn}
        />
      )}
    </>
  );
};

/**
 * My own result after the reveal (I was the active player): the sign or heading and the lead. Another player's result
 * is `WatchReveal`.
 * @param props - Texts, the reveal and the active player (me).
 * @returns the banner.
 */
const ResultBanner = ({
  t,
  reveal,
  active,
}: {
  t: Dictionary;
  reveal: RevealView;
  active: PublicPlayer;
}): ReactNode => {
  const { outcome } = reveal;
  const right = outcome === 'right';
  const sign = right || outcome === 'wrong';
  return (
    <div className={styles.banner} data-testid="phone-result" data-outcome={outcome}>
      <span className={right ? styles.right : styles.wrong}>
        <Icon name={right ? 'check' : 'x'} size={20} strokeWidth={2.5} />
      </span>
      <div className={styles.bannerText}>
        {sign ? (
          <h1 className={styles.sign}>
            <NeonSign
              tone={right ? 'hit' : 'miss'}
              word={right ? 'hit' : 'miss'}
              mode={right ? 'normal' : 'faulty'}
              lang={t.lang}
              size={SIGN_SIZE}
            />
          </h1>
        ) : (
          <h1 className={styles.bannerTitle}>{t.myResult[outcome]}</h1>
        )}
        <span className={styles.lead}>{t.myResultLead[outcome]}</span>
        {outcome === 'wrong' && (
          <span className={styles.lead} data-testid="phone-year-hint">
            {t.yearHint(reveal.card.year, rightGapBounds(active.timeline, reveal.card.year))}
          </span>
        )}
      </div>
    </div>
  );
};

/**
 * Where the card went when another player stole it, on the active player's result.
 * @param props - Texts, the reveal and everyone at the table.
 * @returns the row, or nothing when no steal won.
 */
const StealNote = ({
  t,
  reveal,
  players,
}: {
  t: Dictionary;
  reveal: RevealView;
  players: PublicPlayer[];
}): ReactNode => {
  const stealer = players.find(({ id }) => id === reveal.stolenBy);
  if (!stealer) return null;
  return (
    <div className={styles.answerResult} data-testid="phone-steal-result" data-won="false">
      <span className={styles.wrong}>
        <Icon name="x" size={20} strokeWidth={2.5} />
      </span>
      <div className={styles.bannerText}>
        <span className={styles.answerTyped}>{t.stealCardGoesTo(stealer.name)}</span>
      </div>
    </div>
  );
};

/**
 * What my answer scored: the words I typed (or that I said it out loud), whether it counts and the token won. While
 * the host has not decided yet it says so, with an hourglass. An empty typed answer shows nothing, unless the host
 * gives the token anyway.
 * @param props - Texts and my answer.
 * @returns the row, or nothing.
 */
export const AnswerResult = ({ t, answer }: { t: Dictionary; answer: AnswerView }): ReactNode => {
  const { verdict } = answer;
  const given = verdict === 'given';
  const typed = [answer.title, answer.artist].filter(Boolean).join(' · ');
  if (!typed && answer.mode !== 'voice' && !given) return null;
  const pending = verdict === 'pending';
  return (
    <div className={styles.answerResult} data-testid="phone-answer" data-correct={given} data-verdict={verdict}>
      <span className={given ? styles.right : pending ? styles.pending : styles.wrong}>
        <Icon name={given ? 'check' : pending ? 'hourglass' : 'x'} size={20} strokeWidth={2.5} />
      </span>
      <div className={styles.bannerText}>
        <span className={styles.answerLabel}>{t.myAnswer}</span>
        <span className={styles.answerTyped}>{answer.mode === 'voice' ? t.answerSpoken : typed || t.answerNone}</span>
        <span className={styles.lead}>
          {verdict === 'pending' ? t.answerPending : given ? t.answerCorrect : t.answerWrong}
        </span>
      </div>
      {answer.tokenGranted ? (
        <span className={styles.won} data-testid="phone-token-won">
          <Tokens count={1} max={1} size="md" lang={t.lang} />
          {t.answerTokenWon}
        </span>
      ) : (
        given && <span className={styles.lead}>{t.answerTokenFull}</span>
      )}
    </div>
  );
};

/** The screens where the open sheet would cover what I must tap in time ("Kradnę!", my steal pick). */
const URGENT = new Set<GameScreen>(['steal', 'spick']);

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
  const mine = turn.playerId === me.id;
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
  // On my own result the revealed card shows on my timeline, marked, and not twice
  const landed = reveal && mine && reveal.outcome === 'right';
  const landedAt = landed
    ? me.timeline.findIndex(
        (c) => c.year === reveal.card.year && c.title === reveal.card.title && c.artist === reveal.card.artist,
      )
    : -1;
  const freshCard = landedAt >= 0 ? landedAt : undefined;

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

  const revealParts =
    screen === 'legacyReveal' && reveal && active
      ? watchRevealParts({ t, me, players, active, lockedGap: turn.gap, reveal })
      : null;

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
        return active && <WaitScreen t={t} turn={turn} active={active} />;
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
      case 'legacyMyTurn':
        // One component for the gap pick and the title step, so the open sheet and the typed answer survive the switch
        return (
          // A new turn of mine starts with no gap picked
          <GapPicker
            key={`${table.round}-${turn.playerId}`}
            turnKey={`${table.round}-${turn.playerId}`}
            t={t}
            me={me}
            token={token}
            paused={table.paused}
            pickedGap={turn.pickedGap}
            selectedGap={view.selectedGap}
            clock={turn.clock}
            answerMode={view.answerMode}
            skip={{ enabled: spend.enabled.skip, onAsk: () => spend.ask('skip'), problem: spend.problem }}
          />
        );
      case 'legacyMine':
        return (
          <>
            <PhoneTiles t={t} me={me} target={table.target} />
            {reveal && active ? (
              <>
                <ResultBanner t={t} reveal={reveal} active={active} />
                {freshCard === undefined && <CardRow card={reveal.card} />}
                {reveal.answer && <AnswerResult t={t} answer={reveal.answer} />}
                <StealNote t={t} reveal={reveal} players={players} />
              </>
            ) : null}
            <Timeline title={t.myTimeline} cards={me.timeline} fresh={freshCard} />
          </>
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
      case 'legacyReveal':
        return revealParts?.body;
    }
  };

  // The panel of a legacy reveal screen, kept in reach at the bottom
  const bottom = revealParts?.panel;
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
      {(bottom || trade) && (
        <div className={styles.actions}>
          {bottom}
          {trade && (
            <>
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
            </>
          )}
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
