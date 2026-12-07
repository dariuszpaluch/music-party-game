import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerView, PublicCard, PublicPlayer, RevealView, TableView } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { postAction } from '../shared/postAction';
import { decadeColor, gapBounds } from '../shared/timeline';
import styles from './PhoneGame.module.css';

/** The confirm state of "Zatwierdź" goes back after this long, so a stray second tap later does not lock in. */
const CONFIRM_MS = 4_000;
const TOKEN_HEADER = 'X-Player-Token';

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
    style={{ background: decadeColor(card.year) }}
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
 * My turn: the timeline with tappable gaps and "Zatwierdź". The first tap asks for a second one on the same button.
 * @param props - Texts, my timeline and my seat token.
 * @returns the picker.
 */
const GapPicker = ({ t, timeline, token }: { t: Dictionary; timeline: PublicCard[]; token: string }): ReactNode => {
  const [gap, setGap] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);

  useEffect(() => {
    if (!confirming) return undefined;
    const timer = setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirming]);

  const pick = (next: number): void => {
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
    // On success the live view moves the phone to the result, so only a refusal needs handling here
    void postAction('/api/player/lock-in', { gap }, { [TOKEN_HEADER]: token }).then((refused) => {
      // "Not your turn" for a picker that still shows my turn means the live view is a moment behind: it moves on by itself
      setProblem(refused === 'not-your-turn' ? null : refused);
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
      <div className={styles.actions}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="lock-in-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        <button
          type="button"
          className={confirming ? `${styles.lockIn} ${styles.confirming}` : styles.lockIn}
          data-testid="lock-in"
          disabled={gap === null || sending}
          onClick={submit}
        >
          {sending ? t.lockInSending : confirming ? t.lockInConfirm : t.lockIn}
        </button>
      </div>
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
 * The phone during the game: my turn (pick a gap, lock in), someone else's turn (who plays, my timeline) and the
 * result after the reveal. Layout of docs/mockups/Phone-Turn.dc.html; tokens, title/artist, skip and trade come later.
 * @param props - Texts, the player view of a running game and my seat token.
 * @returns the screen.
 */
export const PhoneGame = ({ t, view, token }: { t: Dictionary; view: PhoneGameView; token: string }): ReactNode => {
  const { me, players, table } = view;
  const { turn } = table;
  const active = players.find(({ id }) => id === turn.playerId);
  const mine = turn.playerId === me.id;
  const myTurnNow = mine && turn.step === 'guessing';
  const freshCard = mine && turn.reveal?.outcome === 'right' ? (turn.gap ?? undefined) : undefined;

  return (
    <section className={styles.game} data-testid="phone-game">
      <div className={styles.top}>
        <span className={styles.dot} style={{ background: me.color }} />
        <span className={styles.me}>{me.name}</span>
        <span className={styles.round}>{t.round(table.round)}</span>
      </div>

      {turn.reveal && active ? (
        <>
          <ResultBanner t={t} reveal={turn.reveal} active={active} mine={mine} />
          <CardRow card={turn.reveal.card} />
        </>
      ) : myTurnNow ? (
        <div className={styles.banner} data-testid="my-turn">
          <Icon name="audio-lines" size={26} />
          <div className={styles.bannerRow}>
            <h1 className={styles.bannerTitle}>{t.yourTurn}</h1>
            <span className={styles.lead}>{t.whereFits}</span>
          </div>
        </div>
      ) : (
        active && (
          <div className={styles.banner} data-testid="their-turn">
            <span className={styles.bigDot} style={{ background: active.color }} />
            <div className={styles.bannerText}>
              <h1 className={styles.bannerTitle}>{t.theirTurn(active.name)}</h1>
              <span className={styles.lead}>{t.theirTurnLead}</span>
            </div>
          </div>
        )
      )}

      {myTurnNow ? (
        // A new turn of mine starts with no gap picked
        <GapPicker key={`${table.round}-${turn.playerId}`} t={t} timeline={me.timeline} token={token} />
      ) : (
        <Timeline title={t.myTimeline} cards={me.timeline} fresh={freshCard} />
      )}
    </section>
  );
};
