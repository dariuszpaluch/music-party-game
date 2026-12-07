import type { CSSProperties, ReactNode } from 'react';
import type { AnswerView, PublicCard, PublicPlayer, RevealView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { Icon } from '../../shared/Icon';
import { decadeColor, gapBounds } from '../../shared/timeline';
import styles from './RevealMain.module.css';

const t = DICTIONARY.pl;

/**
 * A small year card of the reveal timeline.
 * @param props - The card and its role: `landed` (the new card, jumps in), `falling` (the new card, falls off) or `flying` (a stolen card, flies to the stealer).
 * @returns the card.
 */
const SmallCard = ({ card, role }: { card: PublicCard; role?: 'landed' | 'falling' | 'flying' }): ReactNode => (
  <div
    className={role ? `${styles.small} ${styles[role]}` : styles.small}
    style={{ background: decadeColor(card.year) }}
    data-testid={role ? `reveal-card-${role}` : undefined}
  >
    <span className={styles.smallYear}>{card.year}</span>
    <span className={styles.smallTitle}>{card.title}</span>
    {role === 'falling' && <span className={styles.fallsTag}>{t.falls}</span>}
  </div>
);

/**
 * The typed title and artist, the token it won and the host's button to reject (or accept) it.
 * @param props - The answer (null = nothing typed), the judge callback and whether a verdict is on its way.
 * @returns the row.
 */
const AnswerRow = ({
  answer,
  onJudge,
  judging,
}: {
  answer: AnswerView | null;
  onJudge: (accepted: boolean) => void;
  judging: boolean;
}): ReactNode => (
  <div className={styles.answer} data-testid="reveal-answer" data-correct={answer?.correct ?? 'none'}>
    <div className={styles.answerText}>
      <span className={styles.answerLabel}>{t.answerRowLabel}</span>
      {answer ? (
        <span className={styles.answerTyped} data-testid="reveal-answer-text">
          {[answer.title, answer.artist].map((part) => (part ? `„${part}”` : '-')).join(' · ')}
        </span>
      ) : (
        <span className={styles.answerNone} data-testid="reveal-answer-text">
          {t.answerNone}
        </span>
      )}
    </div>
    {answer?.tokenGranted && (
      <span className={styles.plusOne} data-testid="reveal-token-won">
        <span className={styles.coin} />
        +1
      </span>
    )}
    {answer?.correct && !answer.tokenGranted && <span className={styles.answerNone}>{t.answerFull}</span>}
    {answer && (
      <button
        type="button"
        className={styles.judge}
        data-testid="judge-answer"
        disabled={judging}
        onClick={() => onJudge(!answer.correct)}
      >
        {answer.correct ? t.answerReject : t.answerAccept}
      </button>
    )}
  </div>
);

/**
 * What the steals of the turn did (docs/mockups/Host-Reveal.dc.html, right panel): the stealer's timeline with the card
 * flying in, or who lost a token for nothing.
 * @param props - The reveal, the active player and everyone at the table.
 * @returns the panel, or nothing when nobody stole.
 */
const StealResult = ({
  reveal,
  active,
  players,
}: {
  reveal: RevealView;
  active: PublicPlayer;
  players: PublicPlayer[];
}): ReactNode => {
  const { steals, stolenBy, card } = reveal;
  if (!steals.length) return null;
  const stealer = players.find(({ id }) => id === stolenBy);
  const losers = steals.map((steal) => players.find(({ id }) => id === steal.playerId)).filter((p) => p !== undefined);
  const pick = steals.find((steal) => steal.playerId === stolenBy);
  const title = stealer
    ? t.stealsPanelTitle(stealer.name)
    : reveal.outcome === 'right'
      ? t.stealFailedTitle
      : t.stealNobodyTitle;
  const sentence = stealer
    ? t.stealRevealSentence(t.gapShort(gapBounds(active.timeline, pick?.gap ?? 0)), stealer.name)
    : reveal.outcome === 'right'
      ? t.stealFailedSentence
      : t.stealNobodySentence;
  // The card is in the stealer's timeline now: find where, to let it fly in
  const landed = stealer?.timeline.findIndex((other) => other.title === card.title && other.year === card.year);
  return (
    <div
      className={stealer ? `${styles.stealPanel} ${styles.stealWon}` : styles.stealPanel}
      style={{ '--player': stealer?.color ?? 'var(--pink)' } as CSSProperties}
      data-testid="reveal-steal"
      data-stolen-by={stolenBy ?? 'none'}
    >
      <div className={styles.resultHead}>
        <span className={styles.dot} style={{ background: stealer?.color ?? 'var(--pink)' }} />
        <span className={styles.resultName} data-testid="reveal-steal-title">
          {title}
        </span>
      </div>
      <ul className={styles.lost}>
        {losers.map((loser) => (
          <li key={loser.id} className={styles.lostItem} data-testid="reveal-token-lost">
            <span className={styles.dot} style={{ background: loser.color }} />
            {loser.name}
            <span className={styles.lostToken}>
              <span className={styles.emptyCoin} />
              {t.oneTokenLost}
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.sentence}>{sentence}</p>
      {stealer && (
        <div className={styles.cards}>
          {stealer.timeline.map((other, i) => (
            <SmallCard key={i} card={other} role={i === landed ? 'flying' : undefined} />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * The reveal on the TV (docs/mockups/Host-Reveal.dc.html): the song in its
 * decade colour, the active player's result and their timeline, where the card jumps in or falls off.
 * @param props - Active player (their timeline already holds a right card), the locked gap and the revealed song.
 * @returns the main part of the screen.
 */
export const RevealMain = ({
  active,
  players,
  gap,
  reveal,
  onJudge,
  judging,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  gap: number;
  reveal: RevealView;
  /** The host accepts (true) or rejects (false) the typed answer. */
  onJudge: (accepted: boolean) => void;
  judging: boolean;
}): ReactNode => {
  const { card, cover, outcome } = reveal;
  const right = outcome === 'right';
  const ended = outcome === 'ended';
  // On a right gap the card is in the timeline at the gap; on a wrong one the timeline is as before the turn
  const before = right ? active.timeline.filter((_, i) => i !== gap) : active.timeline;
  const gapText = t.gapShort(gapBounds(before, gap));
  return (
    <main className={styles.main} data-testid="reveal" data-outcome={outcome}>
      <section className={styles.song} style={{ background: decadeColor(card.year) }}>
        <div className={styles.cover}>
          {cover ? (
            <img src={cover} alt={t.coverAlt(card.title)} data-testid="reveal-cover" />
          ) : (
            <>
              <Icon name="disc" size={72} strokeWidth={1.5} />
              <span>{t.coverPlaceholder}</span>
            </>
          )}
        </div>
        <div className={styles.songText}>
          <span className={styles.artist} data-testid="reveal-artist">
            {card.artist}
          </span>
          <span className={styles.year} data-testid="reveal-year">
            {card.year}
          </span>
          <h1 className={styles.title} data-testid="reveal-title">
            {card.title}
          </h1>
        </div>
      </section>

      <aside className={styles.aside}>
        <div className={styles.result}>
          <div className={styles.resultHead}>
            <span className={styles.dot} style={{ background: active.color }} />
            <span className={styles.resultName}>{active.name}</span>
            <span className={right ? styles.badgeRight : styles.badgeWrong} data-testid="reveal-outcome">
              <Icon name={right ? 'check' : 'x'} size={16} strokeWidth={2.5} />
              {t.outcome[outcome]}
            </span>
          </div>
          <p className={styles.sentence}>{t.outcomeSentence[outcome](gapText)}</p>
          <AnswerRow answer={reveal.answer} onJudge={onJudge} judging={judging} />
        </div>

        <StealResult reveal={reveal} active={active} players={players} />

        {/* A stolen card does not fall off: it flies to the stealer's timeline in the panel above */}
        {!reveal.stolenBy && (
          <div className={styles.timelineBox} style={{ '--player': active.color } as CSSProperties}>
            <h2 className={styles.timelineTitle}>{t.timelineTitle(active.name, active.timeline.length)}</h2>
            <div className={styles.cards}>
              {before.map((other, i) => (
                // The list only grows by one card per turn; the index is a stable enough key
                <SmallCardAt key={i} index={i} gap={ended ? -1 : gap} card={other} newCard={card} right={right} />
              ))}
              {!ended && gap === before.length && <SmallCard card={card} role={right ? 'landed' : 'falling'} />}
            </div>
          </div>
        )}
      </aside>
    </main>
  );
};

/**
 * One card of the reveal timeline, with the new card in front of it when the locked gap is just before it.
 * @param props - Position, the locked gap, the card, the new card and whether it was a right gap.
 * @returns the card(s).
 */
const SmallCardAt = ({
  index,
  gap,
  card,
  newCard,
  right,
}: {
  index: number;
  gap: number;
  card: PublicCard;
  newCard: PublicCard;
  right: boolean;
}): ReactNode => (
  <>
    {index === gap && <SmallCard card={newCard} role={right ? 'landed' : 'falling'} />}
    <SmallCard card={card} />
  </>
);
