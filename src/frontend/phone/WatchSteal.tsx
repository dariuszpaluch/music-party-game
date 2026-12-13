import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { STEAL_COST, type ClockView, type PublicCard, type PublicPlayer, type StealWindow } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { gapBounds } from '../shared/timeline';
import { secondsLeft, useCountdown } from '../shared/useCountdown';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { GapSlot } from '../ui/GapSlot';
import { Icon } from '../ui/Icon';
import { NeonSign } from '../ui/NeonSign';
import { YearFill } from '../ui/SongCard';
import { TurnBar } from '../ui/TurnBar';
import { PhoneWatch } from './PhoneWatch';
import { Ring } from './Steal';
import type { StealStage } from './watchStage';
import styles from './WatchSteal.module.css';

const TOKEN_HEADER = 'X-Player-Token';
/** Font size of the "KRADNIE!" tube under the thief's avatar. */
const TUBE_SIZE = 22;

/**
 * One year card of the active player's timeline, as a row.
 * @param props - The card.
 * @returns the row.
 */
const CardRow = ({ card }: { card: PublicCard }): ReactNode => (
  <div className={styles.card}>
    <span className={styles.year}>{card.year}</span>
    <span className={styles.song}>
      {card.title} <span className={styles.artist}>· {card.artist}</span>
    </span>
    <YearFill year={card.year} radius={12} className={styles.yearFill} />
  </div>
);

type ThiefStageProps = {
  t: Dictionary;
  steal: StealWindow;
  thief: NonNullable<StealWindow['thief']>;
  /** The thief's seat; missing when they left the table. */
  thiefPlayer: PublicPlayer | undefined;
  activeName: string;
  /** The thief's pick is in `steal.picks`. */
  picked: boolean;
};

/**
 * Another player is the thief: picking (the clock stands still), picked (the window runs again) or timed out without
 * a pick (nobody stole, the window runs). Texts use no gendered verbs.
 * @param props - Texts, the window, the thief and whether their pick came in.
 * @returns the thief on stage with the clock line.
 */
const ThiefStage = ({ t, steal, thief, thiefPlayer, activeName, picked }: ThiefStageProps): ReactNode => {
  const timedOut = !thief.picking && !picked;
  const name = thiefPlayer?.name;
  const title = timedOut && name ? t.stealThiefTimedOut(name) : name ? t.stealThiefName(name) : t.stealSomeone;
  const lead = thief.picking ? t.stealOnTimeline(activeName) : picked ? t.stealThiefPicked : null;
  return (
    <>
      <div className={styles.thief} style={{ '--player': thiefPlayer?.color } as CSSProperties}>
        {thiefPlayer && (
          <span className={styles.thiefAvatar}>
            <Avatar
              avatar={thiefPlayer.avatar}
              name={thiefPlayer.name}
              color={thiefPlayer.color}
              size={104}
              ring="player"
              ringWidth={4}
              gapWidth={4}
            />
          </span>
        )}
        {!timedOut && (
          <span className={styles.tube}>
            <NeonSign tone="steal" word="steals" mode="tube" lang={t.lang} size={TUBE_SIZE} />
          </span>
        )}
        <h1 className={styles.thiefTitle}>{title}</h1>
        {lead && <span className={styles.thiefLead}>{lead}</span>}
      </div>
      <div className={styles.still} data-testid={thief.picking ? 'steal-still' : 'steal-running'}>
        {thief.picking ? <Icon name="pause" size={22} strokeWidth={2.2} /> : <Ring steal={steal} />}
        <div className={styles.stillText}>
          <span className={styles.stillTitle}>
            {thief.picking ? t.stealClockStill : timedOut ? t.stealWindowRunning : t.stealReported}
          </span>
          <span className={styles.stillLead}>
            {thief.picking ? t.stealThiefBusy : timedOut ? null : t.stealWindowRunning}
          </span>
        </div>
      </div>
    </>
  );
};

type WatchStealArgs = {
  t: Dictionary;
  token: string;
  me: PublicPlayer;
  /** Everyone at the table (the thief and the owners of taken gaps). */
  players: PublicPlayer[];
  /** The player whose answer is locked in. */
  active: PublicPlayer;
  /** The gap the active player locked in. */
  lockedGap: number;
  steal: StealWindow;
  /** The clock of the turn: `thiefPick` while the thief chooses a gap. */
  clock: ClockView | null;
  stage: StealStage;
  paused: boolean;
};

/** The parts of a steal stage that `PhoneWatch` puts in its frame. */
export type WatchStealParts = { body: ReactNode; panel: ReactNode };

/**
 * Body and panel of the steal stages (canvas `Phone-Watch`, stages `stealopen`, `othersteals`, `isteal` and
 * `stealdone`). "Kradnę!" stops the clock and makes me the thief (the token is paid): then a tap on a free gap of the
 * active player's timeline selects it and "Zatwierdź" sends the pick. Only a sent pick counts: a gap still selected
 * when the time runs out is not a steal. A hook, not a screen: `PhoneGame` keeps one `PhoneWatch` frame across stages,
 * so an open sheet or a question survives a stage change. It must run on every render; the stage is null when this is
 * not a steal stage.
 * @param args - Texts, my seat, the active player, the locked gap, the window, the clock and the stage; null parts
 * when there is no steal stage.
 * @returns the body and the panel, or null.
 */
export const useWatchSteal = (
  args: Partial<WatchStealArgs> & Pick<WatchStealArgs, 't' | 'token' | 'me' | 'players' | 'paused'>,
): WatchStealParts | null => {
  const { t, token, me, players, active, lockedGap = 0, steal, clock = null, stage, paused } = args;
  const left = useCountdown(steal ?? null);
  const [gap, setGap] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);
  // A pick or a refusal belongs to one stage: a gap left selected must not carry over to the next turn
  useEffect(() => {
    setGap(null);
    setProblem(null);
  }, [stage]);
  // "Kradnę!" removes the button that has the focus: move it to the first free gap
  const frameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (stage === 'isteal') frameRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
  }, [stage]);
  if (!steal || !active || !stage) return null;
  const mine = steal.picks.find((pick) => pick.playerId === me.id);
  const { thief } = steal;
  const thiefPlayer = players.find(({ id }) => id === thief?.playerId);
  const { timeline } = active;
  const lockedText = t.gapShort(gapBounds(timeline, lockedGap));
  const canSteal = !thief && me.tokens >= STEAL_COST && !paused;

  /** Sends a request once at a time; a refusal shows its text. */
  const send = (path: string, body: object): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    void postAction(path, body, { [TOKEN_HEADER]: token }).then((refused) => {
      setProblem(refused);
      inFlight.current = false;
      setSending(false);
      setGap(null);
    });
  };
  /** "Kradnę!": pays the token and makes me the thief. */
  const claim = (): void => send('/api/player/steal/claim', {});
  /** "Zatwierdź": sends the selected gap. */
  const confirm = (): void => {
    if (gap !== null) send('/api/player/steal', { gap });
  };

  /** What sits at a gap of the frame: the locked gap, a gap taken by a thief, my pick or a free gap I may pick. */
  const gapRow = (index: number): ReactNode => {
    if (index === lockedGap) {
      return (
        <div className={styles.locked} data-testid="steal-gap-locked">
          <Icon name="lock" size={18} strokeWidth={2.2} />
          <span className={styles.rowText}>{t.stealLockedGap(active.name, lockedText)}</span>
        </div>
      );
    }
    const pick = steal.picks.find((other) => other.gap === index);
    if (pick) {
      const stealer = players.find(({ id }) => id === pick.playerId);
      if (!stealer) return null;
      return pick.playerId === me.id ? (
        <div className={`${styles.taken} ${styles.takenMine}`} data-testid="steal-gap-mine">
          <Avatar avatar={stealer.avatar} name={stealer.name} color={stealer.color} size={26} />
          <span className={styles.rowText}>{t.stealMine(t.gapShort(gapBounds(timeline, index)))}</span>
        </div>
      ) : (
        <div className={styles.taken} data-testid="steal-gap-taken">
          <Avatar avatar={stealer.avatar} name={stealer.name} color={stealer.color} size={26} />
          <span className={styles.rowText}>{t.stealTakenBy(stealer.name)}</span>
        </div>
      );
    }
    if (stage !== 'isteal') return null;
    const bounds = gapBounds(timeline, index);
    const picked = gap === index;
    return (
      <GapSlot
        dir="h"
        state={picked ? 'stealing' : 'steal'}
        fill
        aria-label={t.gapLabel(bounds)}
        data-testid={`steal-gap-${index}`}
        disabled={sending || paused}
        onClick={() => setGap(index)}
      >
        {picked ? t.stealMine(t.gapShort(bounds)) : t.gapHere}
      </GapSlot>
    );
  };

  const frame = (
    <div
      role="group"
      ref={frameRef}
      aria-label={stage === 'isteal' ? t.stealGroup(active.name) : t.stealFrameTitle(active.name)}
      className={styles.frame}
    >
      <div className={styles.frameHead}>
        <Avatar avatar={active.avatar} name={active.name} color={active.color} size={28} />
        <span className={styles.frameTitle}>{t.stealFrameTitle(active.name)}</span>
        <span className={styles.frameCards}>{t.stealFrameCards(timeline.length)}</span>
      </div>
      {timeline.map((card, i) => (
        <Fragment key={i}>
          {gapRow(i)}
          <CardRow card={card} />
        </Fragment>
      ))}
      {gapRow(timeline.length)}
    </div>
  );

  const problemLine = problem && (
    <p className={styles.problem} role="alert" data-testid="steal-problem">
      {t.gameErrors[problem]}
    </p>
  );

  /** The compact "now playing" row of the open window. */
  const nowPlaying = (
    <div className={styles.compact} style={{ '--player': active.color } as CSSProperties}>
      <span className={styles.compactAvatar}>
        <Avatar
          avatar={active.avatar}
          name={active.name}
          color={active.color}
          size={80}
          ring="player"
          ringWidth={4}
          gapWidth={4}
        />
      </span>
      <div className={styles.compactText}>
        <span className={styles.compactTitle}>{t.theirTurn(active.name)}</span>
        <span className={styles.compactLead}>{t.stealOpenLead}</span>
      </div>
    </div>
  );

  /** The thief on stage; without a known player a generic title stands in. The clock stands still only while the thief picks. */
  const thiefStage = thief && (
    <ThiefStage
      t={t}
      steal={steal}
      thief={thief}
      thiefPlayer={thiefPlayer}
      activeName={active.name}
      picked={steal.picks.some((pick) => pick.playerId === thief.playerId)}
    />
  );

  /** My steal is done: the paid pick, or the message of a pick that ran out of time. */
  const doneBox = mine ? (
    <div className={styles.done} data-testid="steal-done">
      <Icon name="check" size={22} strokeWidth={3} />
      <div className={styles.doneText}>
        <span className={styles.doneTitle}>{t.stealDone(t.gapShort(gapBounds(timeline, mine.gap)))}</span>
        <span className={styles.lead}>{t.stealDoneLead}</span>
      </div>
    </div>
  ) : (
    <p className={styles.timeout} role="status" data-testid="steal-timeout">
      {t.stealTimeout}
    </p>
  );

  const bodies: Record<StealStage, ReactNode> = {
    stealopen: (
      <>
        {nowPlaying}
        {frame}
      </>
    ),
    othersteals: (
      <>
        {thiefStage}
        {frame}
      </>
    ),
    isteal: (
      <>
        <TurnBar
          tone="lime"
          lang={t.lang}
          sub={t.stealPickTitle}
          clock={clock?.name === 'thiefPick' ? clock : steal}
          data-testid="steal-ring"
        />
        {frame}
      </>
    ),
    stealdone: (
      <>
        {doneBox}
        {frame}
      </>
    ),
  };

  const panels: Record<StealStage, ReactNode> = {
    stealopen: (
      <div className={styles.panel}>
        <div className={styles.panelTop}>
          <Ring steal={steal} />
          <span className={styles.panelText}>{t.stealPanelText(active.name, lockedText)}</span>
        </div>
        {problemLine}
        <Button
          variant="steal"
          size="xl"
          full
          data-testid="steal-button"
          sub={`${t.stealCost} · ${t.stealSeconds(secondsLeft(left))}`}
          disabled={!canSteal || sending}
          onClick={claim}
        >
          {t.stealButton}
        </Button>
        {me.tokens < STEAL_COST ? (
          <span className={styles.hint}>{t.stealNoTokens}</span>
        ) : (
          paused && <span className={styles.hint}>{t.pausedPhone}</span>
        )}
      </div>
    ),
    othersteals: null,
    isteal: (
      <div className={styles.pick}>
        {problemLine}
        <Button
          variant="steal"
          size="xl"
          full
          data-testid="steal-confirm"
          disabled={gap === null || sending || paused}
          onClick={confirm}
        >
          {t.confirmGap}
        </Button>
        <span className={styles.hint}>{t.stealHint}</span>
      </div>
    ),
    stealdone: problemLine,
  };

  return {
    body: (
      <div className={styles.body} data-testid="steal-challenger">
        {bodies[stage]}
      </div>
    ),
    panel: panels[stage],
  };
};

/**
 * A steal stage in its own `PhoneWatch` frame (what `PhoneGame` builds from `useWatchSteal`).
 * @param props - The arguments of the hook plus the round and the phase chip.
 * @returns the screen part under the header.
 */
export const WatchSteal = ({
  round,
  phaseChip,
  ...args
}: WatchStealArgs & { round: number; phaseChip: ReactNode }): ReactNode => {
  const parts = useWatchSteal(args);
  return (
    <PhoneWatch
      t={args.t}
      me={args.me}
      token={args.token}
      stage={args.stage}
      round={round}
      phaseChip={phaseChip}
      paused={args.paused}
      panel={parts?.panel}
    >
      {parts?.body}
    </PhoneWatch>
  );
};
