import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import type {
  AnswerMode,
  AnswerView,
  ClockView,
  PlayerView,
  PublicCard,
  PublicPlayer,
  RevealView,
  TableView,
} from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { rightGapBounds } from '../shared/reveal';
import { gapBounds } from '../shared/timeline';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { GapSlot } from '../ui/GapSlot';
import { Icon } from '../ui/Icon';
import { NeonSign } from '../ui/NeonSign';
import { YearFill } from '../ui/SongCard';
import { Tokens } from '../ui/Tokens';
import { TurnBar } from '../ui/TurnBar';
import { clearDraft, loadDraft, saveDraft } from './draft';
import styles from './PhoneGame.module.css';
import { PhoneTiles } from './PhoneTiles';
import { SpendActions } from './SpendActions';
import { StealChallenger, StealOthersBanner } from './Steal';
import { TitleSheet } from './TitleSheet';

const TOKEN_HEADER = 'X-Player-Token';
/** Font size of the TRAFIONE! and PUDŁO signs: the longest word fits the banner text at 320 px. */
const SIGN_SIZE = 24;

/** A player view of a running game. */
export type PhoneGameView = PlayerView & { table: TableView };

/**
 * One year card as a row (docs/mockups/Phone-Turn.dc.html).
 * @param props - The card; `fresh` marks the card that just landed.
 * @returns the row.
 */
const CardRow = ({ card, fresh = false }: { card: PublicCard; fresh?: boolean }): ReactNode => (
  <div className={fresh ? `${styles.card} ${styles.fresh}` : styles.card} data-testid="phone-card">
    <span className={styles.year}>{card.year}</span>
    <span className={styles.song}>
      <span className={styles.title}>{card.title}</span>
      <span className={styles.artist}>{card.artist}</span>
    </span>
    <YearFill year={card.year} radius={12} className={styles.yearFill} />
  </div>
);

/**
 * My turn: the timeline with tappable gaps. A tap only selects a gap (the server keeps it for a reload and for the
 * timeout, the TV does not see it). "Zatwierdź miejsce" tells the server (the title step starts) and opens the sheet
 * with the title and artist fields and "Zatwierdź" (`TitleSheet`). When the gap pick runs out with a gap selected, the
 * server confirms it and the sheet opens by itself. The picked gap and the title clock live on the server, so a reload
 * or an undo brings the sheet back.
 * @param props - Texts, my seat and timeline, the gaps the server has for me, the clock and whether the host paused.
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
  const [mode, setMode] = useState(answerMode);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);

  useEffect(() => saveDraft(turnKey, { title, artist }), [turnKey, title, artist]);
  useEffect(() => {
    if (!selecting.current) setSelected(selectedGap);
  }, [selectedGap]);
  // A gap the server confirmed (my "Zatwierdź miejsce", or the gap-pick timeout took my selection) opens the sheet
  useEffect(() => {
    if (pickedGap !== null) setOpen(true);
  }, [pickedGap]);

  /** A skip brings a new song: the typed answer belonged to the old one. */
  const skipped = (): void => {
    clearDraft();
    setOpen(false);
    setTitle('');
    setArtist('');
    setProblem(null);
  };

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
  /** "Zatwierdź miejsce": the sheet opens at once, the server starts the title step (or changes the gap). */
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
    void postAction('/api/player/lock-in', { gap: pickedGap, title, artist, mode }, { [TOKEN_HEADER]: token }).then(
      (refused) => {
        // "Not your turn" for a picker that still shows my turn means the live view is a moment behind: it moves on by itself
        setProblem(refused === 'not-your-turn' ? null : refused);
        // A refused lock-in leaves the turn open: the draft is still needed
        if (refused) saveDraft(turnKey, { title, artist });
        inFlight.current = false;
        setSending(false);
      },
    );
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
        <SpendActions t={t} token={token} tokens={tokens} paused={paused} canSkip onSkipped={skipped}>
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
        </SpendActions>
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
          mode={mode}
          onMode={setMode}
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
 * A read-only timeline.
 * @param props - Texts, title, the cards and the index of a card that just landed.
 * @returns the list.
 */
const Timeline = ({ title, cards, fresh }: { title: string; cards: PublicCard[]; fresh?: number }): ReactNode => (
  <section className={styles.mine} aria-label={title}>
    <h2 className={styles.mineTitle}>{title}</h2>
    <div className={styles.timeline} data-testid="my-timeline">
      {cards.map((card, i) => (
        <CardRow key={i} card={card} fresh={i === fresh} />
      ))}
    </div>
  </section>
);

/**
 * The result after the reveal: mine or the active player's, with the song.
 * @param props - Texts, the reveal, the active player and whether it is me.
 * @returns the banner.
 */
const ResultBanner = ({
  t,
  reveal,
  active,
  mine,
}: {
  t: Dictionary;
  reveal: RevealView;
  active: PublicPlayer;
  mine: boolean;
}): ReactNode => {
  const { outcome } = reveal;
  const right = outcome === 'right';
  const sign = right || outcome === 'wrong';
  const title = mine ? t.myResult[outcome] : t.theirResult(active.name, t.outcome[outcome]);
  // The sign is the heading of a right or wrong gap, so for another player the first lead says whose turn it was
  const leads = mine ? [t.myResultLead[outcome]] : sign ? [title, t.waitNext] : [t.waitNext];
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
          <h1 className={styles.bannerTitle}>{title}</h1>
        )}
        {leads.map((lead) => (
          <span key={lead} className={styles.lead}>
            {lead}
          </span>
        ))}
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
 * What the steals did to me: my steal worked or failed, or where the stolen card went.
 * @param props - Texts, the reveal, my id and everyone at the table.
 * @returns the row, or nothing when no steal touched me.
 */
const StealNote = ({
  t,
  reveal,
  meId,
  players,
}: {
  t: Dictionary;
  reveal: RevealView;
  meId: string;
  players: PublicPlayer[];
}): ReactNode => {
  const mySteal = reveal.steals.find((steal) => steal.playerId === meId);
  const stealer = players.find(({ id }) => id === reveal.stolenBy);
  if (!mySteal && !stealer) return null;
  const won = reveal.stolenBy === meId;
  const title = mySteal ? (won ? t.stealWon : t.stealLost) : t.stealCardGoesTo(stealer?.name ?? '');
  return (
    <div className={styles.answerResult} data-testid="phone-steal-result" data-won={won}>
      <span className={won ? styles.stolen : styles.wrong}>
        <Icon name={won ? 'check' : 'x'} size={20} strokeWidth={2.5} />
      </span>
      <div className={styles.bannerText}>
        <span className={styles.answerTyped}>{title}</span>
        {mySteal && <span className={styles.lead}>{won ? t.stealWonLead : t.stealLostLead}</span>}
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

/**
 * The phone during the game: my turn (pick a gap, lock in), someone else's turn (who plays, my timeline) and the
 * result after the reveal. Layout of docs/mockups/Phone-Turn.dc.html; skip and trade sit under the timeline.
 * @param props - Texts, the player view of a running game and my seat token.
 * @returns the screen.
 */
export const PhoneGame = ({ t, view, token }: { t: Dictionary; view: PhoneGameView; token: string }): ReactNode => {
  const { me, players, table } = view;
  const { turn } = table;
  const active = players.find(({ id }) => id === turn.playerId);
  const mine = turn.playerId === me.id;
  const myTurnNow = mine && turn.step === 'guessing';
  const { steal } = turn;
  const late = table.pending.includes(me.id);
  // The revealed card that landed on my timeline (my right gap or my steal) shows there, marked, and not twice
  const { reveal } = turn;
  const landed = reveal && ((mine && reveal.outcome === 'right') || reveal.stolenBy === me.id);
  const landedAt = landed
    ? me.timeline.findIndex(
        (c) => c.year === reveal.card.year && c.title === reveal.card.title && c.artist === reveal.card.artist,
      )
    : -1;
  const freshCard = landedAt >= 0 ? landedAt : undefined;

  // The tie-break or last-round chip: in the top row, or above the turn bar on my turn
  const phaseChip = table.tieBreak ? (
    <Chip tone="teal" size="sm" data-testid="phone-tie-break">
      {t.tieBreak()}
    </Chip>
  ) : (
    table.lastRound && (
      <Chip tone="teal" size="sm" data-testid="phone-last-round">
        {t.lastRound}
      </Chip>
    )
  );

  return (
    <section className={styles.game} data-testid="phone-game" data-led>
      {!myTurnNow && (
        <>
          <div className={styles.top}>
            <Avatar avatar={me.avatar} name={me.name} color={me.color} size={28} />
            <span className={styles.me}>{me.name}</span>
            <span className={styles.round}>{t.round(table.round)}</span>
            {phaseChip}
          </div>

          <PhoneTiles t={t} me={me} target={table.target} />
        </>
      )}

      {table.paused && (
        <div className={styles.paused} role="status" data-testid="phone-paused">
          <Icon name="pause" size={26} strokeWidth={2.5} />
          <div className={styles.bannerText}>
            <h1 className={styles.bannerTitle}>{t.pausedTitle}</h1>
            <span className={styles.lead}>{t.pausedPhone}</span>
          </div>
        </div>
      )}

      {turn.reveal && active ? (
        <>
          <ResultBanner t={t} reveal={turn.reveal} active={active} mine={mine} />
          {freshCard === undefined && <CardRow card={turn.reveal.card} />}
          {mine && turn.reveal.answer && <AnswerResult t={t} answer={turn.reveal.answer} />}
          <StealNote t={t} reveal={turn.reveal} meId={me.id} players={players} />
        </>
      ) : steal && active && mine ? (
        <StealOthersBanner t={t} steal={steal} />
      ) : steal && active ? null : myTurnNow ? (
        <div className={styles.myTurn} data-testid="my-turn">
          {phaseChip && <div className={styles.phase}>{phaseChip}</div>}
          <TurnBar
            tone="yellow"
            lang={t.lang}
            sub={turn.clock?.name === 'title' ? t.titleTime : t.whereFitsSong}
            clock={turn.clock}
            data-testid={turn.clock?.name === 'title' ? 'title-clock' : 'gap-clock'}
            data-frozen={turn.clock?.frozen}
          />
        </div>
      ) : late ? (
        <div className={styles.banner} data-testid="late-banner">
          <Icon name="users" size={26} />
          <div className={styles.bannerText}>
            <h1 className={styles.bannerTitle}>{t.lateTitle}</h1>
            <span className={styles.lead}>{t.lateLead}</span>
          </div>
        </div>
      ) : (
        active && (
          <div className={styles.banner} data-testid="their-turn">
            <Avatar avatar={active.avatar} name={active.name} color={active.color} size={48} ring="player" />
            <div className={styles.bannerText}>
              <h1 className={styles.bannerTitle}>{t.theirTurn(active.name)}</h1>
              <span className={styles.lead}>{turn.clock?.name === 'title' ? t.theirTurnTyping : t.theirTurnLead}</span>
            </div>
          </div>
        )
      )}

      {steal && active && !mine ? (
        <StealChallenger
          t={t}
          token={token}
          me={me}
          players={players}
          active={active}
          lockedGap={turn.gap ?? 0}
          steal={steal}
          clock={turn.clock}
          paused={table.paused}
        />
      ) : myTurnNow ? (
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
        />
      ) : (
        <>
          <Timeline title={t.myTimeline} cards={me.timeline} fresh={freshCard} />
          <div className={styles.actions}>
            {/* The active player's timeline is locked until the reveal, so trading is off for them (the server refuses it) */}
            <SpendActions
              t={t}
              token={token}
              tokens={me.tokens}
              paused={table.paused || (mine && steal !== null)}
              canSkip={false}
            />
          </div>
        </>
      )}
    </section>
  );
};
