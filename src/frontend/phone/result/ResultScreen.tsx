import type { ReactNode } from 'react';

import type { AnswerView, PublicCard, PublicPlayer, RevealView } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { rightPositionBounds } from '../../shared/reveal';
import { Avatar } from '../../ui/Avatar';
import { Chip } from '../../ui/Chip';
import { NeonSign } from '../../ui/NeonSign';
import { YearFill } from '../../ui/SongCard';
import type { GameScreenKind } from '../gameScreen';
import { InfoScreen } from '../InfoScreen';
import styles from './ResultScreen.module.css';

export type ResultKind = Extract<GameScreenKind, 'good' | 'bad' | 'stealWon' | 'stealLost' | 'reveal'>;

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

const SIGNS = {
  good: { tone: 'hit', word: 'hit', mode: 'normal', size: 36 },
  bad: { tone: 'miss', word: 'miss', mode: 'faulty', size: 40 },
  stealWon: { tone: 'steal', word: 'stolenCard', mode: 'normal', size: 28 },
  stealLost: { tone: 'miss', word: 'miss', mode: 'faulty', size: 40 },
} as const;

const badLead = (t: Dictionary, reveal: RevealView, active: PublicPlayer, thief: PublicPlayer | undefined): string => {
  if (reveal.outcome === 'timeout') {
    return t.resultTimeoutLead;
  }

  if (reveal.outcome === 'ended') {
    return t.resultEndedLead;
  }

  const position = t.positionShort(rightPositionBounds(active.timeline, reveal.card.year));

  return thief ? t.resultBadStolenLead(position, thief.name) : t.resultBadLead(position);
};

const answerNote = (t: Dictionary, answer: AnswerView | null): string | null => {
  if (!answer) {
    return null;
  }

  if (answer.verdict === 'given') {
    return answer.tokenGranted ? null : t.answerTokensFull;
  }

  const said = answer.mode === 'voice' || answer.title !== '' || answer.artist !== '';

  return answer.verdict === 'pending' && said ? t.answerJudging : null;
};

const FX_BY_SCREEN: { [S in Exclude<ResultKind, 'reveal'>]: 'teal' | 'lime' | 'grey' } = {
  good: 'teal',
  bad: 'grey',
  stealWon: 'lime',
  stealLost: 'grey',
};

const revealLineOf = (
  t: Dictionary,
  { thief, outcome, active }: { thief: PublicPlayer | undefined; outcome: RevealView['outcome']; active: PublicPlayer },
): string => {
  if (thief) {
    return t.resultTaken(thief.name);
  }

  return outcome === 'right' ? t.resultKept(active.name) : t.resultDropped(active.name);
};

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
    const line = revealLineOf(t, { thief, outcome, active });

    return (
      <InfoScreen
        data-testid="phone-result"
        data-outcome={outcome}
        art={
          <>
            <Avatar
              avatar={active.avatar}
              name={active.name}
              color={active.color}
              size={104}
              ring="player"
              ringWidth={4}
              gapWidth={4}
            />
            <span className={styles.turn} style={{ color: active.color }} data-testid="reveal-turn">
              {t.revealTurn(active.name)}
            </span>
            <ResultCard card={card} />
          </>
        }
        title={<span {...(thief && { 'data-testid': 'phone-steal-result', 'data-won': 'false' })}>{line}</span>}
      />
    );
  }

  const { size, ...sign } = SIGNS[screen];
  const steal = screen === 'stealWon' || screen === 'stealLost';
  const lead = {
    good: t.resultGoodLead,
    bad: badLead(t, reveal, active, thief),
    stealWon: t.resultStealWonLead,
    stealLost: t.resultStealLostLead,
  }[screen];
  const tokenWon = !steal && reveal.answer?.tokenGranted;
  const note = steal ? null : answerNote(t, reveal.answer);

  return (
    <InfoScreen
      data-testid={steal ? 'phone-steal-result' : 'phone-result'}
      data-outcome={outcome}
      data-won={steal ? String(screen === 'stealWon') : undefined}
      title={<NeonSign {...sign} lang={t.lang} size={size} />}
      sub={<span data-testid="result-lead">{lead}</span>}
    >
      <ResultCard card={card} fx={FX_BY_SCREEN[screen]} />
      <div className={styles.chips}>
        {screen === 'good' && <Chip tone="teal">{t.revealPlusCard}</Chip>}
        {screen === 'stealWon' && <Chip tone="steal">{t.revealPlusCard}</Chip>}
        {screen === 'stealLost' && <Chip tone="red">{t.oneTokenLost}</Chip>}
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
