import type { CSSProperties, ReactNode } from 'react';

import type { AnswerView, PublicCard, PublicPlayer, RevealView, TableView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { gapBounds, yearColor } from '../../shared/timeline';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { NeonSign } from '../../ui/NeonSign';
import { SongCard } from '../../ui/SongCard';
import { Tokens } from '../../ui/Tokens';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { CoverCredit } from './CoverCredit';
import { StepTag } from './HostPlayPanel';
import { PlayerList, type RowActionProps } from './PlayerList';
import styles from './RevealMain.module.css';
import { cardSizeOf, LOW_SCREEN, screenTierOf, TALL_SCREEN } from './turnLayout';
import turnStyles from './TurnMain.module.css';

const t = DICTIONARY.pl;
/** The summary shows after the show: its KRADNIE! tube strikes on when the panel pops in. */
const STEAL_SIGN_DELAY_S = 0.4;

type CardRole = 'landed' | 'falling' | 'flying';

const RevealTimeline = ({
  owner,
  cards,
  stolen,
  children,
}: {
  owner: PublicPlayer;
  cards: { card: PublicCard; role?: CardRole }[];
  stolen: boolean;
  children: ReactNode;
}): ReactNode => {
  const tall = useMediaQuery(TALL_SCREEN);
  const low = useMediaQuery(LOW_SCREEN);
  const size = cardSizeOf(cards.length, screenTierOf({ tall, low }));

  return (
    <div
      className={`${turnStyles.timelineBox} ${stolen ? styles.stolenBox : styles.outlined}`}
      style={{ '--player': owner.color } as CSSProperties}
    >
      <div className={turnStyles.timelineHead}>
        <h2 className={turnStyles.timelineTitle}>{t.timelineTitle(owner.name, owner.timeline.length)}</h2>
        <span className={turnStyles.olderNewer}>{t.olderNewer}</span>
      </div>
      <div className={turnStyles.timeline} data-size={size}>
        {cards.map(({ card, role }, i) => (
          // The list only grows by one card per turn; the index is a stable enough key
          <div key={i} className={turnStyles.slot}>
            <span className={turnStyles.spacer} />
            <SongCard
              card={card}
              size={size}
              className={role && styles[role]}
              data-testid={role ? `reveal-card-${role}` : 'tv-card'}
            >
              {role === 'falling' && (
                <Chip tone="red" solid size="sm" className={styles.fallsTag}>
                  {t.falls}
                </Chip>
              )}
            </SongCard>
          </div>
        ))}
        <span className={turnStyles.spacer} />
      </div>
      {children}
    </div>
  );
};

const spokenTextOf = (verdict: AnswerView['verdict']): string => {
  if (verdict === 'pending') {
    return t.answerSpokenAsk;
  }

  return verdict === 'given' ? t.verdictGiven : t.verdictNone;
};

const shownAnswerOf = (answer: AnswerView): { className: string; text: string } => {
  if (answer.mode === 'voice') {
    return { className: styles.answerTyped, text: spokenTextOf(answer.verdict) };
  }

  if (!answer.title && !answer.artist) {
    return { className: styles.answerNone, text: t.answerNone };
  }

  const typed = [answer.title, answer.artist].map((part) => (part ? `„${part}”` : '-')).join(' · ');

  return { className: styles.answerTyped, text: typed };
};

/** Only an answer the app did not accept (spoken, empty, wrong, no time) waits for the host. */
const AnswerRow = ({
  answer,
  onJudge,
  judging,
  hostPlays,
}: {
  answer: AnswerView | null;
  onJudge: (accepted: boolean) => void;
  judging: boolean;
  hostPlays: boolean;
}): ReactNode => {
  if (!answer) {
    return null;
  }

  const { verdict, mode } = answer;
  const voice = mode === 'voice';
  const shown = shownAnswerOf(answer);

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
        <span className={shown.className} data-testid="reveal-answer-text">
          {shown.text}
        </span>
      </div>
      {verdict === 'pending' && (
        <>
          <Button
            variant="primary"
            icon="disc"
            data-testid="verdict-give"
            disabled={judging}
            onClick={() => onJudge(true)}
          >
            {hostPlays ? t.hostRight : t.answerGive}
          </Button>
          <Button variant="gold" data-testid="verdict-no" disabled={judging} onClick={() => onJudge(false)}>
            {hostPlays ? t.hostWrong : t.answerNo}
          </Button>
        </>
      )}
      {verdict === 'given' && answer.tokenGranted && (
        <span className={styles.plusOne} data-testid="reveal-token-won">
          <Tokens count={1} max={1} size="md" lang="pl" />
          +1
        </span>
      )}
      {verdict === 'given' && !answer.tokenGranted && <span className={styles.answerNone}>{t.answerFull}</span>}
      {verdict === 'none' && !voice && <span className={styles.answerNone}>{t.verdictNone}</span>}
    </div>
  );
};

const StealResult = ({ reveal, players }: { reveal: RevealView; players: PublicPlayer[] }): ReactNode => {
  const { steals, stolenBy } = reveal;

  if (!steals.length) {
    return null;
  }

  const losers = steals.map((steal) => players.find(({ id }) => id === steal.playerId)).filter((p) => p !== undefined);
  // The thief comes first: the others only lost a token
  const rows = [...losers.filter(({ id }) => id === stolenBy), ...losers.filter(({ id }) => id !== stolenBy)];
  const title = reveal.outcome === 'right' ? t.stealFailedTitle : t.stealNobodyTitle;

  return (
    <div className={styles.stealPanel} data-testid="reveal-steal" data-stolen-by={stolenBy ?? 'none'}>
      {!stolenBy && (
        <div className={styles.resultHead}>
          <span className={styles.dot} />
          <span className={styles.resultName} data-testid="reveal-steal-title">
            {title}
          </span>
        </div>
      )}
      <ul className={styles.lost}>
        {rows.map((loser) => {
          const thief = loser.id === stolenBy;

          return (
            <li key={loser.id} className={styles.lostItem} data-testid="reveal-token-lost">
              <Avatar
                avatar={loser.avatar}
                name={loser.name}
                color={loser.color}
                size={36}
                ring={thief ? 'steal' : undefined}
                ringGap="var(--surface)"
              />
              <span
                className={thief ? styles.thiefName : styles.lostName}
                data-testid={thief ? 'reveal-steal-title' : undefined}
              >
                {loser.name}
              </span>
              {thief && <NeonSign tone="steal" word="steals" mode="tube" size={20} delay={STEAL_SIGN_DELAY_S} />}
              <span className={styles.lostToken}>
                <Chip tone="yellow" icon="x">
                  {t.oneTokenLost}
                </Chip>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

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

type Gained = { id: string; tone: 'hit' | 'steal' };

const gainedOf = (stolenBy: string | null, isRight: boolean, activeId: string): Gained | undefined => {
  if (stolenBy) {
    return { id: stolenBy, tone: 'steal' };
  }

  return isRight ? { id: activeId, tone: 'hit' } : undefined;
};

export const RevealMain = ({
  active,
  players,
  table,
  gap,
  reveal,
  trackId,
  onJudge,
  judging,
  rowActions,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  table: TableView;
  gap: number;
  reveal: RevealView;
  trackId: string | null;
  onJudge: (accepted: boolean) => void;
  judging: boolean;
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
                <>
                  <img src={cover} alt={t.coverAlt(card.title)} data-testid="reveal-cover" />
                  <CoverCredit trackId={trackId} />
                </>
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
              <span className={styles.outcome}>
                <Chip tone={right ? 'teal' : 'red'} icon={right ? 'check' : 'x'} data-testid="reveal-outcome">
                  {t.outcome[outcome]}
                </Chip>
              </span>
            </div>
            <p className={styles.sentence}>{t.outcomeSentence[outcome](gapText)}</p>
            <AnswerRow answer={reveal.answer} onJudge={onJudge} judging={judging} hostPlays={!active.phone} />
          </div>
        </div>

        <RevealTimeline owner={owner} cards={cards} stolen={stealer !== undefined}>
          <StealResult reveal={reveal} players={players} />
        </RevealTimeline>
      </section>

      <PlayerList
        active={active}
        players={players}
        table={table}
        rowActions={rowActions}
        gained={gainedOf(reveal.stolenBy, right, active.id)}
      />
    </main>
  );
};
