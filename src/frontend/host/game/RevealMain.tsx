import type { CSSProperties, ReactNode } from 'react';

import type { AnswerView, PublicCard, PublicPlayer, RevealView, TableView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { gapBounds, yearColor } from '../../shared/timeline';
import { Icon } from '../../ui/Icon';
import { StepTag } from './HostPlayPanel';
import { PlayerList, type RowActionProps } from './PlayerList';
import styles from './RevealMain.module.css';
import { YearCard } from './TurnMain';
import turnStyles from './TurnMain.module.css';

const t = DICTIONARY.pl;

/** What the reveal does to a card of the shown timeline. */
type CardRole = 'landed' | 'falling' | 'flying';

/**
 * The timeline under the song, laid out as in the turn, with the new card jumping in, falling off or flying in.
 * @param props - Whose timeline it is, its cards (each with its role in the reveal) and the steal result under them.
 * @returns the timeline box.
 */
const RevealTimeline = ({
  owner,
  cards,
  children,
}: {
  owner: PublicPlayer;
  cards: { card: PublicCard; role?: CardRole }[];
  children: ReactNode;
}): ReactNode => (
  <div className={`${turnStyles.timelineBox} ${styles.outlined}`} style={{ '--player': owner.color } as CSSProperties}>
    <div className={turnStyles.timelineHead}>
      <h2 className={turnStyles.timelineTitle}>{t.timelineTitle(owner.name, owner.timeline.length)}</h2>
      <span className={turnStyles.olderNewer}>{t.olderNewer}</span>
    </div>
    <div className={turnStyles.timeline}>
      {cards.map(({ card, role }, i) => (
        // The list only grows by one card per turn; the index is a stable enough key
        <div key={i} className={turnStyles.slot}>
          <span className={turnStyles.gap} />
          <YearCard card={card} className={role && styles[role]} testId={role && `reveal-card-${role}`}>
            {role === 'falling' && <span className={styles.fallsTag}>{t.falls}</span>}
          </YearCard>
        </div>
      ))}
      <span className={turnStyles.gap} />
    </div>
    {children}
  </div>
);

/**
 * The answer, the token it won and, while the verdict is open, the host's "+1 żeton" and "Nie". Only an answer the app
 * did not accept (spoken, empty, wrong, no time) waits for the host.
 * @param props - The answer (null = the turn had none), the judge callback and whether a verdict is on its way.
 * @returns the row, or nothing when the turn had no answer.
 */
const AnswerRow = ({
  answer,
  onJudge,
  judging,
  hostPlays,
}: {
  answer: AnswerView | null;
  onJudge: (accepted: boolean) => void;
  judging: boolean;
  /** The host plays this turn (no phone): the buttons say "Dobrze" and "Źle". */
  hostPlays: boolean;
}): ReactNode => {
  if (!answer) return null;
  const { verdict, mode } = answer;
  const voice = mode === 'voice';
  const typed = [answer.title, answer.artist].map((part) => (part ? `„${part}”` : '-')).join(' · ');
  const spokenText = verdict === 'pending' ? t.answerSpokenAsk : verdict === 'given' ? t.verdictGiven : t.verdictNone;
  return (
    <div
      className={verdict === 'pending' ? `${styles.answer} ${styles.answerOpen}` : styles.answer}
      data-testid="reveal-answer"
      data-verdict={verdict}
      data-mode={mode}
      data-correct={verdict === 'given'}
    >
      <div className={styles.answerText}>
        <span className={styles.answerLabel}>{voice ? t.answerSpokenLabel : t.answerRowLabel}</span>
        {voice ? (
          <span className={styles.answerTyped} data-testid="reveal-answer-text">
            {spokenText}
          </span>
        ) : answer.title || answer.artist ? (
          <span className={styles.answerTyped} data-testid="reveal-answer-text">
            {typed}
          </span>
        ) : (
          <span className={styles.answerNone} data-testid="reveal-answer-text">
            {t.answerNone}
          </span>
        )}
      </div>
      {verdict === 'pending' && (
        <>
          <button
            type="button"
            className={styles.give}
            data-testid="verdict-give"
            disabled={judging}
            onClick={() => onJudge(true)}
          >
            <span className={styles.giveCoin} />
            {hostPlays ? t.hostRight : t.answerGive}
          </button>
          <button
            type="button"
            className={styles.judge}
            data-testid="verdict-no"
            disabled={judging}
            onClick={() => onJudge(false)}
          >
            {hostPlays ? t.hostWrong : t.answerNo}
          </button>
        </>
      )}
      {verdict === 'given' && answer.tokenGranted && (
        <span className={styles.plusOne} data-testid="reveal-token-won">
          <span className={styles.coin} />
          +1
        </span>
      )}
      {verdict === 'given' && !answer.tokenGranted && <span className={styles.answerNone}>{t.answerFull}</span>}
      {verdict === 'none' && !voice && <span className={styles.answerNone}>{t.verdictNone}</span>}
    </div>
  );
};

/**
 * What the steals of the turn did: who took the card, or who lost a token for nothing.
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
  const { steals, stolenBy } = reveal;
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
  return (
    <div className={styles.stealPanel} data-testid="reveal-steal" data-stolen-by={stolenBy ?? 'none'}>
      <div className={styles.resultHead}>
        {stealer ? <PlayerAvatar avatar={stealer.avatar} className={styles.avatar} /> : <span className={styles.dot} />}
        <span className={styles.resultName} data-testid="reveal-steal-title">
          {title}
        </span>
      </div>
      <ul className={styles.lost}>
        {losers.map((loser) => (
          <li key={loser.id} className={styles.lostItem} data-testid="reveal-token-lost">
            <PlayerAvatar avatar={loser.avatar} className={styles.avatar} />
            {loser.name}
            <span className={styles.lostToken}>
              <span className={styles.emptyCoin} />
              {t.oneTokenLost}
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.sentence}>{sentence}</p>
    </div>
  );
};

/**
 * Whose timeline the reveal shows and what happens to each card on it.
 * @param active - The active player (their timeline already holds a right card).
 * @param stealer - The player who took the card, if any.
 * @param reveal - The revealed song and the outcome.
 * @param gap - The locked gap.
 * @returns the owner of the timeline and its cards with their roles.
 */
const shownTimeline = (
  active: PublicPlayer,
  stealer: PublicPlayer | undefined,
  { card, outcome }: RevealView,
  gap: number,
): { owner: PublicPlayer; cards: { card: PublicCard; role?: CardRole }[] } => {
  const plain = (cards: PublicCard[]) => cards.map((other) => ({ card: other }));
  // A stolen card does not fall off: the stealer's timeline shows it flying in
  if (stealer) {
    const isNew = (other: PublicCard) => other.title === card.title && other.year === card.year;
    return {
      owner: stealer,
      cards: stealer.timeline.map((other) => ({ card: other, role: isNew(other) ? ('flying' as const) : undefined })),
    };
  }
  switch (outcome) {
    case 'right':
      return {
        owner: active,
        cards: active.timeline.map((other, i) => ({ card: other, role: i === gap ? ('landed' as const) : undefined })),
      };
    case 'timeout':
    case 'ended':
      return { owner: active, cards: plain(active.timeline) };
    case 'wrong':
      return {
        owner: active,
        cards: [
          ...plain(active.timeline.slice(0, gap)),
          { card, role: 'falling' },
          ...plain(active.timeline.slice(gap)),
        ],
      };
  }
};

/**
 * The reveal on the TV, in the layout of the turn: the song and the result on top, the timeline where the card jumps in,
 * falls off or flies to the stealer, and the players on the right.
 * @param props - Active player (their timeline already holds a right card), everyone at the table, the table,
 * the locked gap and the revealed song.
 * @returns the main part of the screen.
 */
export const RevealMain = ({
  active,
  players,
  table,
  gap,
  reveal,
  onJudge,
  judging,
  rowActions,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  /** The table: the turn order, the target, the late players. */
  table: TableView;
  gap: number;
  reveal: RevealView;
  /** The host accepts (true) or rejects (false) the typed answer. */
  onJudge: (accepted: boolean) => void;
  judging: boolean;
  /** Buttons on the row of a player (the host's steal and trade). */
  rowActions?: (player: PublicPlayer) => RowActionProps;
}): ReactNode => {
  const { card, cover, outcome } = reveal;
  const right = outcome === 'right';
  // On a right gap the card is in the timeline at the gap; on a wrong one the timeline is as before the turn
  const before = right ? active.timeline.filter((_, i) => i !== gap) : active.timeline;
  const gapText = t.gapShort(gapBounds(before, gap));
  const stealer = players.find(({ id }) => id === reveal.stolenBy);
  const { owner, cards } = shownTimeline(active, stealer, reveal, gap);
  return (
    <main className={turnStyles.main} data-testid="reveal" data-outcome={outcome}>
      <section className={turnStyles.left}>
        <div className={styles.top}>
          <div className={styles.song} style={{ background: yearColor(card.year) }}>
            <div className={styles.cover}>
              {cover ? (
                <img src={cover} alt={t.coverAlt(card.title)} data-testid="reveal-cover" />
              ) : (
                <>
                  <Icon name="disc" size={48} strokeWidth={1.5} />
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
          </div>

          <div className={styles.result}>
            <div className={styles.resultHead}>
              <PlayerAvatar avatar={active.avatar} className={styles.avatar} />
              {!active.phone && <StepTag n={4} />}
              <span className={styles.resultName}>{active.name}</span>
              <span className={right ? styles.badgeRight : styles.badgeWrong} data-testid="reveal-outcome">
                <Icon name={right ? 'check' : 'x'} size={16} strokeWidth={2.5} />
                {t.outcome[outcome]}
              </span>
            </div>
            <p className={styles.sentence}>{t.outcomeSentence[outcome](gapText)}</p>
            <AnswerRow answer={reveal.answer} onJudge={onJudge} judging={judging} hostPlays={!active.phone} />
          </div>
        </div>

        <RevealTimeline owner={owner} cards={cards}>
          <StealResult reveal={reveal} active={active} players={players} />
        </RevealTimeline>
      </section>

      <PlayerList
        active={active}
        players={players}
        table={table}
        rowActions={rowActions}
        gainedId={reveal.stolenBy ?? (right ? active.id : undefined)}
      />
    </main>
  );
};
