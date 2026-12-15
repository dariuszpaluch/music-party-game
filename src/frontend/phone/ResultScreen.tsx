import type { ReactNode } from 'react';

import type { AnswerView, PublicCard, PublicPlayer, RevealView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { rightGapBounds } from '../shared/reveal';
import { Chip } from '../ui/Chip';
import { NeonSign } from '../ui/NeonSign';
import { YearFill } from '../ui/SongCard';
import type { GameScreen } from './gameScreen';
import { InfoScreen } from './InfoScreen';
import styles from './ResultScreen.module.css';

/** The screens this component draws: my result, my steal result and the reveal of a turn I only watch. */
export type ResultKind = Extract<GameScreen, 'good' | 'bad' | 'swin' | 'sbad' | 'reveal'>;

/**
 * The revealed card as a row (canvas `Phone-Mini`, `iCard`): the year, the title and the artist on the colour of the
 * year. `fx` is the frame: a teal glow on a hit, a lime glow on a won steal, grey when the card is out.
 * @param props - The card and its frame.
 * @returns the row.
 */
const ResultCard = ({ card, fx }: { card: PublicCard; fx?: 'teal' | 'lime' | 'grey' }): ReactNode => (
  <div className={[styles.card, fx && styles[fx]].filter(Boolean).join(' ')} data-testid="phone-card">
    <YearFill year={card.year} radius={16} className={styles.yearFill} />
    <span className={styles.year}>{card.year}</span>
    <span className={styles.song}>
      <span className={styles.title}>{card.title}</span>
      <span className={styles.artist}>{card.artist}</span>
    </span>
  </div>
);

/** The neon heading of each result (canvas `iNeonStyle`): word, colour, tube mode and the font size that fits 320 px. */
const SIGNS = {
  good: { tone: 'hit', word: 'hit', mode: 'normal', size: 36 },
  bad: { tone: 'miss', word: 'miss', mode: 'faulty', size: 40 },
  swin: { tone: 'steal', word: 'stolenCard', mode: 'normal', size: 28 },
  sbad: { tone: 'miss', word: 'miss', mode: 'faulty', size: 40 },
} as const;

/**
 * The sub line of my result: what happened to the card, with the right place when the gap was wrong.
 * @param t - Texts.
 * @param reveal - The reveal of the turn.
 * @param active - The active player (me).
 * @param thief - Who stole the card, when somebody did.
 * @returns the line.
 */
const badLead = (t: Dictionary, reveal: RevealView, active: PublicPlayer, thief: PublicPlayer | undefined): string => {
  if (reveal.outcome === 'timeout') return t.resultTimeoutLead;
  if (reveal.outcome === 'ended') return t.resultEndedLead;
  const gap = t.gapShort(rightGapBounds(active.timeline, reveal.card.year));
  return thief ? t.resultBadStolenLead(gap, thief.name) : t.resultBadLead(gap);
};

/**
 * The small grey line about my answer: the host has not decided yet, or the token cap stopped the token. Nothing for
 * no answer, a "Nie" or a granted token.
 * @param t - Texts.
 * @param answer - My answer of the turn, when there is one.
 * @returns the line, or null.
 */
const answerNote = (t: Dictionary, answer: AnswerView | null): string | null => {
  if (!answer) return null;
  if (answer.verdict === 'given') return answer.tokenGranted ? null : t.answerTokensFull;
  const said = answer.mode === 'voice' || answer.title !== '' || answer.artist !== '';
  return answer.verdict === 'pending' && said ? t.answerJudging : null;
};

/**
 * What every phone shows after the reveal (canvas `Phone-Mini`, layout `info`, parts `good`, `bad`, `swin`, `sbad`):
 * my result, my steal result, or for the others the card and one line about the active player.
 * @param props - Texts, the screen, the reveal, the active player and everyone at the table.
 * @returns the screen.
 */
export const ResultScreen = ({
  t,
  screen,
  reveal,
  active,
  players,
}: {
  t: Dictionary;
  screen: ResultKind;
  reveal: RevealView;
  active: PublicPlayer;
  players: PublicPlayer[];
}): ReactNode => {
  const { card, outcome } = reveal;
  const thief = players.find(({ id }) => id === reveal.stolenBy);
  if (screen === 'reveal') {
    const line = thief
      ? t.resultTaken(thief.name)
      : outcome === 'right'
        ? t.resultKept(active.name)
        : t.resultDropped(active.name);
    return (
      <InfoScreen
        data-testid="phone-result"
        data-outcome={outcome}
        art={<ResultCard card={card} />}
        title={<span {...(thief && { 'data-testid': 'phone-steal-result', 'data-won': 'false' })}>{line}</span>}
      />
    );
  }

  const { size, ...sign } = SIGNS[screen];
  const steal = screen === 'swin' || screen === 'sbad';
  const lead = {
    good: t.resultGoodLead,
    bad: badLead(t, reveal, active, thief),
    swin: t.resultStealWonLead,
    sbad: t.resultStealLostLead,
  }[screen];
  // The token for the title shows only once it is granted: not while the host's verdict is open
  const tokenWon = !steal && reveal.answer?.tokenGranted;
  const note = steal ? null : answerNote(t, reveal.answer);
  return (
    <InfoScreen
      data-testid={steal ? 'phone-steal-result' : 'phone-result'}
      data-outcome={outcome}
      data-won={steal ? String(screen === 'swin') : undefined}
      title={<NeonSign {...sign} lang={t.lang} size={size} />}
      sub={<span data-testid="result-lead">{lead}</span>}
    >
      <ResultCard card={card} fx={screen === 'good' ? 'teal' : screen === 'swin' ? 'lime' : 'grey'} />
      <div className={styles.chips}>
        {screen === 'good' && <Chip tone="teal">{t.revealPlusCard}</Chip>}
        {screen === 'swin' && <Chip tone="steal">{t.revealPlusCard}</Chip>}
        {screen === 'sbad' && <Chip tone="red">{t.oneTokenLost}</Chip>}
        {tokenWon && (
          <Chip tone="yellow" data-testid="phone-token-won">
            {t.answerTokenWon}
          </Chip>
        )}
      </div>
      {note && (
        <p className={styles.note} data-testid="answer-note">
          {note}
        </p>
      )}
    </InfoScreen>
  );
};
