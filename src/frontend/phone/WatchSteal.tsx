import { Fragment, useRef, useState, type CSSProperties, type ReactNode } from 'react';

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

type WatchStealProps = {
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
  round: number;
  phaseChip: ReactNode;
  paused: boolean;
};

/**
 * Someone else's turn while the steal window is open or used (canvas `Phone-Watch`, stages `stealopen`, `othersteals`,
 * `isteal` and `stealdone`). "Kradnę!" stops the clock and makes me the thief (the token is paid): then a tap on a free
 * gap of the active player's timeline selects it and "Zatwierdź miejsce" sends the pick. Only a sent pick counts: a gap
 * still selected when the time runs out is not a steal. The panel of the stage sits above my dock.
 * @param props - Texts, my seat, the active player, the locked gap, the window, the clock, the stage and the status row.
 * @returns the screen part under the header.
 */
export const WatchSteal = ({
  t,
  token,
  me,
  players,
  active,
  lockedGap,
  steal,
  clock,
  stage,
  round,
  phaseChip,
  paused,
}: WatchStealProps): ReactNode => {
  const left = useCountdown(steal);
  const [gap, setGap] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);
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
  const claim = (): void => send('/api/player/steal/claim', {});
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
        <span className={styles.tube}>
          <NeonSign tone="steal" word="steals" mode="tube" lang={t.lang} size={TUBE_SIZE} />
        </span>
        <h1 className={styles.thiefTitle}>{thiefPlayer ? t.stealThiefName(thiefPlayer.name) : t.stealSomeone}</h1>
        <span className={styles.thiefLead}>{t.stealOnTimeline(active.name)}</span>
      </div>
      <div className={styles.still} data-testid={thief.picking ? 'steal-still' : 'steal-running'}>
        {thief.picking ? <Icon name="pause" size={22} strokeWidth={2.2} /> : <Ring steal={steal} />}
        <div className={styles.stillText}>
          <span className={styles.stillTitle}>{thief.picking ? t.stealClockStill : t.stealReported}</span>
          <span className={styles.stillLead}>{thief.picking ? t.stealThiefBusy : t.stealWindowRunning}</span>
        </div>
      </div>
    </>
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

  return (
    <PhoneWatch
      t={t}
      me={me}
      token={token}
      stage={stage}
      round={round}
      phaseChip={phaseChip}
      paused={paused}
      panel={panels[stage]}
    >
      <div className={styles.body} data-testid="steal-challenger">
        {bodies[stage]}
      </div>
    </PhoneWatch>
  );
};
