import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import type { ClockView, PublicPlayer, TurnView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { useCountdown } from '../shared/useCountdown';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { PlayerDock } from '../ui/PlayerDock';
import { YearFill } from '../ui/SongCard';
import { TimerRing } from '../ui/TimerRing';
import styles from './PhoneWatch.module.css';
import { useSpend } from './SpendActions';
import { TimelineCards } from './Timeline';
import type { WatchStage } from './watchStage';

/**
 * The 128 px ring of the active player's clock; a component of its own so the countdown re-renders only the ring.
 * @param props - The clock and the ring colour (a CSS colour).
 * @returns the ring.
 */
const HeroRing = ({ clock, color }: { clock: ClockView; color: string }): ReactNode => (
  <TimerRing
    size="md"
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    // The ring has no tone for "someone else's clock": its colour variable takes the neutral or the player's colour
    style={{ '--tone': color } as CSSProperties}
  />
);

/**
 * The active player on stage while they pick a gap or type the title (canvas `Phone-Watch`, stages `picking` and
 * `typing`): big avatar in their colour, what they do, their clock and the strip of their cards. In `typing` the strip
 * has a "?" at the gap they confirmed.
 * @param props - Texts, the turn, the active player and whether they type the title.
 * @returns the hero.
 */
export const WatchHero = ({
  t,
  turn,
  active,
  typing,
}: {
  t: Dictionary;
  turn: TurnView;
  active: PublicPlayer;
  typing: boolean;
}): ReactNode => {
  const { name, timeline } = active;
  const cells: ReactNode[] = timeline.map((card, i) => (
    <span key={i} className={styles.cell}>
      <YearFill year={card.year} radius={10} />
      <span className={styles.cellYear}>{card.year}</span>
    </span>
  ));
  // A new tap after "Zmień miejsce" is where the TV shows the "?" too
  const shownGap = turn.selectedGap ?? turn.pickedGap;
  if (typing && shownGap !== null) {
    cells.splice(
      shownGap,
      0,
      <span key="gap" role="img" aria-label={t.watchGapSlot(name)} className={styles.slot} data-testid="watch-gap">
        ?
      </span>,
    );
  }
  return (
    <div className={styles.hero} style={{ '--player': active.color } as CSSProperties} data-testid="their-turn">
      <Avatar
        avatar={active.avatar}
        name={name}
        color={active.color}
        size={112}
        ring="player"
        ringWidth={4}
        glow
        gapWidth={4}
      />
      <h1 className={styles.heroTitle}>{t.theirTurn(name)}</h1>
      <span className={styles.doing}>{typing ? t.theirTurnTyping : t.watchPicking}</span>
      <span className={styles.heroLead}>{typing ? t.watchTypingLead : t.theirTurnLead}</span>
      {turn.clock && (
        <div className={styles.clock} data-testid="watch-clock" data-frozen={turn.clock.frozen}>
          <HeroRing clock={turn.clock} color={typing ? active.color : 'var(--text-2)'} />
          <span className={styles.clockLabel}>{typing ? t.watchTitleClock(name) : t.watchGapClock(name)}</span>
        </div>
      )}
      <div className={styles.strip}>
        <span className={styles.stripHead}>
          <Avatar avatar={active.avatar} name={name} color={active.color} size={22} />
          {t.watchStrip(name, timeline.length)}
        </span>
        <div className={styles.cells}>{cells}</div>
      </div>
    </div>
  );
};

/**
 * My timeline over the whole screen, read-only. A native `<dialog>`: focus goes in, Esc closes it. Mount it to open it.
 * @param props - Texts, my cards and what to do once it is closed (`byKey`: closed with Esc).
 * @returns the sheet.
 */
const TimelineSheet = ({
  t,
  me,
  onClose,
}: {
  t: Dictionary;
  me: PublicPlayer;
  onClose: (byKey: boolean) => void;
}): ReactNode => {
  const ref = useRef<HTMLDialogElement>(null);
  // Esc fires `cancel` before `close`
  const byKey = useRef(false);
  useEffect(() => {
    // Strict mode runs effects twice: opening an open dialog throws
    if (ref.current && !ref.current.open) ref.current.showModal();
    // iOS Safari scrolls the page behind a modal dialog: freeze it while the sheet is open
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby="my-timeline-title"
      data-testid="my-timeline-sheet"
      onCancel={() => {
        byKey.current = true;
      }}
      onClose={() => onClose(byKey.current)}
    >
      <div className={styles.sheetHead}>
        <h2 id="my-timeline-title" className={styles.sheetTitle}>
          {t.myTimeline}
        </h2>
        <Button size="md" icon="x" data-testid="my-timeline-close" onClick={() => ref.current?.close()}>
          {t.myTimelineClose}
        </Button>
      </div>
      <TimelineCards cards={me.timeline} />
    </dialog>
  );
};

/** The status line of each stage: its text, the eye icon (not my turn and nothing to do) and the lime colour (I can act). */
const STATUS: Partial<Record<WatchStage, (t: Dictionary) => { text: string; eye: boolean; lime: boolean }>> = {
  picking: (t) => ({ text: t.watchStatus, eye: true, lime: false }),
  typing: (t) => ({ text: t.watchStatus, eye: true, lime: false }),
  othersteals: (t) => ({ text: t.watchStatus, eye: true, lime: false }),
  stealopen: (t) => ({ text: t.watchCanSteal, eye: false, lime: true }),
  isteal: (t) => ({ text: t.watchStealing, eye: false, lime: true }),
  stealdone: (t) => ({ text: t.watchAwaitReveal, eye: false, lime: true }),
  reveal: (t) => ({ text: t.watchReveal, eye: true, lime: false }),
};

/**
 * Someone else's turn on my phone (canvas `Phone-Watch`): the status row (round, tie-break or last round, whether I
 * may act), the body of the stage and my dock at the bottom (not while I pick a steal gap). The dock opens my
 * timeline and asks "Tak / Nie" before a trade.
 * @param props - Texts, my seat and token, the stage, the round, the phase chip, whether the game is paused, the panel,
 * the win outline of the dock and the body of the stage.
 * @returns the screen part under the header.
 */
export const PhoneWatch = ({
  t,
  me,
  token,
  stage,
  round,
  phaseChip,
  paused,
  panel,
  win = false,
  children,
}: {
  t: Dictionary;
  me: PublicPlayer;
  token: string;
  stage: WatchStage;
  round: number;
  /** The tie-break or last-round chip, or nothing. */
  phaseChip: ReactNode;
  paused: boolean;
  /** What must stay in reach above the dock (the lime steal panel, or the confirm button of my steal pick). */
  panel?: ReactNode;
  /** My steal won: the dock gets the lime outline. */
  win?: boolean;
  /** The body of the stage. */
  children: ReactNode;
}): ReactNode => {
  const [sheet, setSheet] = useState(false);
  const dock = useRef<HTMLButtonElement | null>(null);
  const spend = useSpend({ t, token, tokens: me.tokens, paused });
  const status = STATUS[stage]?.(t) ?? null;
  // The open sheet would cover "Kradnę!" or my steal pick, and the steal window is short.
  useEffect(() => {
    if (stage === 'stealopen' || stage === 'isteal') setSheet(false);
  }, [stage]);
  return (
    <div className={styles.watch} data-testid="watch" data-stage={stage}>
      <div className={styles.status}>
        <Chip size="sm">{t.round(round)}</Chip>
        {phaseChip}
        {status && (
          <span
            className={status.lime ? `${styles.statusText} ${styles.statusLime}` : styles.statusText}
            role="status"
            data-testid="watch-status"
          >
            {status.eye && <Icon name="eye" size={18} />}
            {status.text}
          </span>
        )}
      </div>
      {children}
      {(panel || stage !== 'isteal') && (
        <div className={styles.actions}>
          {panel}
          {stage !== 'isteal' && (
            <>
              {spend.prompt}
              <PlayerDock
                player={me}
                lang={t.lang}
                onShowTimeline={(opener) => {
                  dock.current = opener;
                  setSheet(true);
                }}
                onTrade={() => spend.ask('trade')}
                tradeDisabled={paused || spend.question !== null}
                win={win}
              />
            </>
          )}
        </div>
      )}
      {sheet && (
        <TimelineSheet
          t={t}
          me={me}
          onClose={(byKey) => {
            setSheet(false);
            // Safari does not focus a tapped button, so the dialog gives the focus to the page. Only a keyboard user
            // needs it back on the dock: after a tap a focus ring there would look like a bug
            if (byKey) dock.current?.focus();
          }}
        />
      )}
    </div>
  );
};
