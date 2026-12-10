import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import {
  ANSWER_MAX_LENGTH,
  MAX_TOKENS,
  type AnswerView,
  type ClockView,
  type PlayerView,
  type PublicCard,
  type PublicPlayer,
  type RevealView,
  type TableView,
} from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { PlayerAvatar } from '../shared/PlayerAvatar';
import { postAction } from '../shared/postAction';
import { gapBounds, yearColor } from '../shared/timeline';
import { secondsLeft, useCountdown } from '../shared/useCountdown';
import { clearDraft, loadDraft, saveDraft } from './draft';
import styles from './PhoneGame.module.css';
import { PhoneTiles } from './PhoneTiles';
import { SpendActions } from './SpendActions';
import { StealChallenger, StealOthersBanner } from './Steal';

const TOKEN_HEADER = 'X-Player-Token';
const MS_PER_S = 1_000;

/** A player view of a running game. */
export type PhoneGameView = PlayerView & { table: TableView };

/**
 * One year card as a row (docs/mockups/Phone-Turn.dc.html).
 * @param props - The card; `fresh` marks the card that just landed.
 * @returns the row.
 */
const CardRow = ({ card, fresh = false }: { card: PublicCard; fresh?: boolean }): ReactNode => (
  <div
    className={fresh ? `${styles.card} ${styles.fresh}` : styles.card}
    style={{ background: yearColor(card.year) }}
    data-testid="phone-card"
  >
    <span className={styles.year}>{card.year}</span>
    <span className={styles.song}>
      <span className={styles.title}>{card.title}</span>
      <span className={styles.artist}>{card.artist}</span>
    </span>
  </div>
);

/**
 * The time left to pick a gap: a bar that empties and the seconds (docs/mockups/Phone-Turn.dc.html).
 * @param props - Texts and the gap-pick clock.
 * @returns the timer row.
 */
const GapClock = ({ t, clock }: { t: Dictionary; clock: ClockView }): ReactNode => {
  const left = useCountdown(clock);
  return (
    <div
      className={styles.clock}
      role="timer"
      aria-label={t.gapPickTimeLabel(Math.round(clock.durationMs / MS_PER_S))}
      data-testid="gap-clock"
      data-frozen={clock.frozen}
    >
      <span className={styles.clockLabel}>{t.gapPickTime}</span>
      <span className={styles.clockBar}>
        <span style={{ transform: `scaleX(${Math.min(1, left / clock.durationMs)})` }} />
      </span>
      <span className={styles.clockSeconds} data-testid="gap-clock-seconds">
        {secondsLeft(left)} s
      </span>
    </div>
  );
};

/**
 * My turn: the timeline with tappable gaps and "Zatwierdź". The first tap asks for a second one on the same button.
 * @param props - Texts, my timeline, my seat token and whether the host paused the game (no lock-in then).
 * @returns the picker.
 */
const GapPicker = ({
  t,
  timeline,
  token,
  paused,
  turnKey,
  tokens,
}: {
  t: Dictionary;
  timeline: PublicCard[];
  token: string;
  paused: boolean;
  /** Names the turn for the draft that survives a reload. */
  turnKey: string;
  tokens: number;
}): ReactNode => {
  const [draft] = useState(() => loadDraft(turnKey));
  const [gap, setGap] = useState<number | null>(draft.gap);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const [title, setTitle] = useState(draft.title);
  const [artist, setArtist] = useState(draft.artist);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);

  useEffect(() => saveDraft(turnKey, { gap, title, artist }), [turnKey, gap, title, artist]);

  // A trade adds a card to my timeline, so a picked gap would point at the wrong place
  const cardCount = useRef(timeline.length);
  useEffect(() => {
    if (cardCount.current === timeline.length) return;
    cardCount.current = timeline.length;
    setGap(null);
    setConfirming(false);
  }, [timeline.length]);

  /** A skip brings a new song: the gap and the typed answer belonged to the old one. */
  const skipped = (): void => {
    clearDraft();
    setGap(null);
    setTitle('');
    setArtist('');
    setConfirming(false);
    setProblem(null);
  };

  /** Tells the TV where the card would go. Only a preview: a refusal changes nothing on the phone. */
  const point = (at: number | null): void => {
    void postAction('/api/player/pick', { gap: at }, { [TOKEN_HEADER]: token });
  };
  // A gap restored from the draft after a reload shows on the TV again
  useEffect(() => {
    if (draft.gap !== null) point(draft.gap);
    // Once, for the gap the draft had
  }, []);

  const pick = (next: number): void => {
    point(next);
    setGap(next);
    setConfirming(false);
    setProblem(null);
  };
  const submit = (): void => {
    if (gap === null) return;
    if (!confirming) return setConfirming(true);
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    clearDraft();
    // On success the live view moves the phone to the result, so only a refusal needs handling here
    void postAction('/api/player/lock-in', { gap, title, artist }, { [TOKEN_HEADER]: token }).then((refused) => {
      // "Not your turn" for a picker that still shows my turn means the live view is a moment behind: it moves on by itself
      setProblem(refused === 'not-your-turn' ? null : refused);
      // A refused lock-in leaves the turn open: the draft is still needed
      if (refused) saveDraft(turnKey, { gap, title, artist });
      inFlight.current = false;
      setSending(false);
      setConfirming(false);
    });
  };

  /** One gap button: a thin line with a plus, or the white "? Tutaj, po 1992" pill when picked. */
  const gapButton = (index: number): ReactNode => {
    const bounds = gapBounds(timeline, index);
    const picked = gap === index;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={picked}
        aria-label={t.gapLabel(bounds)}
        className={picked ? styles.gapPicked : styles.gap}
        data-testid={`gap-${index}`}
        disabled={paused}
        onClick={() => pick(index)}
      >
        {picked ? (
          <>
            <span className={styles.mark}>?</span>
            {t.gapPicked(bounds)}
          </>
        ) : (
          <>
            <span className={styles.line} />
            <Icon name="plus" size={16} strokeWidth={2.5} />
            <span className={styles.line} />
          </>
        )}
      </button>
    );
  };

  return (
    <>
      <div role="radiogroup" aria-label={t.pickGapGroup} className={styles.timeline} data-testid="gap-picker">
        {timeline.map((card, i) => (
          // The list only grows by one card per turn; the index is a stable enough key
          <Fragment key={i}>
            {gapButton(i)}
            <CardRow card={card} />
          </Fragment>
        ))}
        {gapButton(timeline.length)}
      </div>
      <div className={styles.answer}>
        <div className={styles.field}>
          <label htmlFor="answer-title" className={styles.fieldLabel}>
            {t.titleLabel} {tokens < MAX_TOKENS && <span className={styles.bonus}>{t.titleBonus}</span>}
          </label>
          <input
            id="answer-title"
            data-testid="answer-title"
            className={styles.input}
            type="text"
            value={title}
            maxLength={ANSWER_MAX_LENGTH}
            placeholder={t.optional}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={paused}
            enterKeyHint="next"
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="answer-artist" className={styles.fieldLabel}>
            {t.artistLabel}
          </label>
          <input
            id="answer-artist"
            data-testid="answer-artist"
            className={styles.input}
            type="text"
            value={artist}
            maxLength={ANSWER_MAX_LENGTH}
            placeholder={t.optional}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={paused}
            enterKeyHint="done"
            onChange={(event) => setArtist(event.target.value)}
          />
        </div>
      </div>
      <div className={styles.actions}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="lock-in-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        <SpendActions t={t} token={token} tokens={tokens} paused={paused} canSkip onSkipped={skipped} />
        <button
          type="button"
          className={styles.lockIn}
          data-testid="lock-in"
          disabled={gap === null || sending || paused}
          onClick={submit}
        >
          {sending ? t.lockInSending : t.lockIn}
        </button>
      </div>
      {confirming && gap !== null && (
        <LockInAsk
          t={t}
          gap={t.gapPicked(gapBounds(timeline, gap))}
          title={title.trim()}
          artist={artist.trim()}
          busy={sending || paused}
          onYes={submit}
          onBack={() => setConfirming(false)}
        />
      )}
    </>
  );
};

/**
 * "Zatwierdzić?": the picked gap and the typed answer, before the lock-in that reveals the song. A native `<dialog>`, so
 * focus stays inside and the back gesture or Esc closes it.
 * @param props - Texts, the gap and the answer as typed, whether the answer is on its way, and the two choices.
 * @returns the dialog.
 */
const LockInAsk = ({
  t,
  gap,
  title,
  artist,
  busy,
  onYes,
  onBack,
}: {
  t: Dictionary;
  gap: string;
  title: string;
  artist: string;
  busy: boolean;
  onYes: () => void;
  onBack: () => void;
}): ReactNode => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // Strict mode runs effects twice: opening an open dialog throws
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} className={styles.ask} aria-labelledby="lock-in-ask" data-testid="lock-in-ask" onClose={onBack}>
      <h2 id="lock-in-ask" className={styles.askTitle}>
        {t.lockInAsk}
      </h2>
      <p className={styles.askGap}>{gap}</p>
      <p className={styles.askAnswer} data-testid="lock-in-ask-answer">
        {title || artist ? t.lockInAskAnswer(title, artist) : t.lockInAskNoAnswer}
      </p>
      <div className={styles.askButtons}>
        <button type="button" className={styles.askBack} data-testid="lock-in-back" onClick={onBack}>
          {t.lockInBack}
        </button>
        <button type="button" className={styles.lockIn} data-testid="lock-in-yes" disabled={busy} onClick={onYes}>
          {busy ? t.lockInSending : t.lockInConfirm}
        </button>
      </div>
    </dialog>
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
}): ReactNode => (
  <div className={styles.banner} data-testid="phone-result" data-outcome={reveal.outcome}>
    <span className={reveal.outcome === 'right' ? styles.right : styles.wrong}>
      <Icon name={reveal.outcome === 'right' ? 'check' : 'x'} size={22} strokeWidth={3} />
    </span>
    <div className={styles.bannerText}>
      <h1 className={styles.bannerTitle}>
        {mine ? t.myResult[reveal.outcome] : t.theirResult(active.name, t.outcome[reveal.outcome])}
      </h1>
      <span className={styles.lead}>{mine ? t.myResultLead[reveal.outcome] : t.waitNext}</span>
    </div>
  </div>
);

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
      <span className={won ? styles.right : styles.wrong}>
        <Icon name={won ? 'check' : 'x'} size={22} strokeWidth={3} />
      </span>
      <div className={styles.bannerText}>
        <span className={styles.answerTyped}>{title}</span>
        {mySteal && <span className={styles.lead}>{won ? t.stealWonLead : t.stealLostLead}</span>}
      </div>
    </div>
  );
};

/**
 * What my typed answer scored: the words I typed, whether they matched and the token won.
 * @param props - Texts and my answer.
 * @returns the row.
 */
const AnswerResult = ({ t, answer }: { t: Dictionary; answer: AnswerView }): ReactNode => (
  <div className={styles.answerResult} data-testid="phone-answer" data-correct={answer.correct}>
    <span className={answer.correct ? styles.right : styles.wrong}>
      <Icon name={answer.correct ? 'check' : 'x'} size={22} strokeWidth={3} />
    </span>
    <div className={styles.bannerText}>
      <span className={styles.answerLabel}>{t.myAnswer}</span>
      <span className={styles.answerTyped}>{[answer.title, answer.artist].filter(Boolean).join(' · ')}</span>
      <span className={styles.lead}>{answer.correct ? t.answerCorrect : t.answerWrong}</span>
    </div>
    {answer.tokenGranted ? (
      <span className={styles.won} data-testid="phone-token-won">
        <span className={styles.coin} />
        {t.answerTokenWon}
      </span>
    ) : (
      answer.correct && <span className={styles.lead}>{t.answerTokenFull}</span>
    )}
  </div>
);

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

  return (
    <section className={styles.game} data-testid="phone-game">
      <div className={styles.top}>
        <PlayerAvatar avatar={me.avatar} className={styles.avatar} />
        <span className={styles.me}>{me.name}</span>
        <span className={styles.round}>{t.round(table.round)}</span>
        {table.tieBreak ? (
          <span className={styles.lastRound} data-testid="phone-tie-break">
            {t.tieBreak()}
          </span>
        ) : (
          table.lastRound && (
            <span className={styles.lastRound} data-testid="phone-last-round">
              {t.lastRound}
            </span>
          )
        )}
      </div>

      <PhoneTiles t={t} me={me} target={table.target} />

      {table.paused && (
        <div className={styles.paused} role="status" data-testid="phone-paused">
          <Icon name="pause" size={24} strokeWidth={2.5} />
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
          <div className={styles.myTurnHead}>
            <Icon name="audio-lines" size={26} />
            <div className={styles.bannerRow}>
              <h1 className={styles.bannerTitle}>{t.yourTurn}</h1>
              <span className={styles.lead}>{t.whereFits}</span>
            </div>
          </div>
          {turn.clock?.name === 'gapPick' && (
            <>
              <GapClock t={t} clock={turn.clock} />
              <span className={styles.clockHint}>{t.gapPickHint}</span>
            </>
          )}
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
            <PlayerAvatar avatar={active.avatar} className={styles.bigAvatar} />
            <div className={styles.bannerText}>
              <h1 className={styles.bannerTitle}>{t.theirTurn(active.name)}</h1>
              <span className={styles.lead}>{t.theirTurnLead}</span>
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
          paused={table.paused}
        />
      ) : myTurnNow ? (
        // A new turn of mine starts with no gap picked
        <GapPicker
          key={`${table.round}-${turn.playerId}`}
          turnKey={`${table.round}-${turn.playerId}`}
          tokens={me.tokens}
          t={t}
          timeline={me.timeline}
          token={token}
          paused={table.paused}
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
