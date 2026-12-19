import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ANSWER_MAX_LENGTH, MAX_TOKENS, type AnswerMode, type ClockView } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { secondsLeft, useCountdown } from '../shared/useCountdown';
import { Button } from '../ui/Button';
import { ClockRing } from '../ui/ClockRing';
import { Icon } from '../ui/Icon';
import { Input } from '../ui/Input';
import styles from './AnswerStepScreen.module.css';
import { clearDraft, loadDraft, saveDraft, type Draft } from './draft';

const PLAYER_KEY_HEADER = 'X-Player-Key';
const EMPTY_ANSWER: Draft = { title: '', artist: '' };

type AnswerProps = {
  t: Dictionary;
  playerKey: string;
  position: number;
  turnKey: string;
  clock: ClockView | null;
};
type TypeProps = AnswerProps & {
  tokens: number;
};

const useGiveAnswer = (
  playerKey: string,
  position: number,
  mode: AnswerMode,
  turnKey: string,
): { sending: boolean; problem: GameProblem | null; send: (answer: Draft) => void } => {
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const inFlight = useRef(false);

  const send = (answer: Draft): void => {
    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSending(true);
    setProblem(null);
    clearDraft();
    void postAction('/api/player/answer', { position, ...answer, mode }, { [PLAYER_KEY_HEADER]: playerKey }).then(
      (refused) => {
        setProblem(refused === 'not-your-turn' ? null : refused);

        if (refused) {
          saveDraft(turnKey, answer);
        }

        inFlight.current = false;
        setSending(false);
      },
    );
  };

  return { sending, problem, send };
};

const BigSeconds = ({ t, clock }: { t: Dictionary; clock: ClockView }): ReactNode => {
  const seconds = secondsLeft(useCountdown(clock));

  return (
    <span className={styles.seconds} role="timer" aria-label={t.sayLeft(seconds)} data-testid="answer-step-clock">
      {seconds}
    </span>
  );
};

const AnswerStepRing = ({ clock }: { clock: ClockView }): ReactNode => (
  <ClockRing
    size="sm"
    tone="title"
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    data-testid="answer-step-clock"
    data-frozen={clock.frozen}
  />
);

export const SayScreen = ({ t, playerKey, position, turnKey, clock }: AnswerProps): ReactNode => {
  const { sending, problem, send } = useGiveAnswer(playerKey, position, 'voice', turnKey);

  return (
    <>
      <div className={styles.say} data-testid="voice-screen">
        {clock && <BigSeconds t={t} clock={clock} />}
        <span className={styles.now}>
          <Icon name="mic" size={26} />
          {t.sayNow}
        </span>
        <h1 className={styles.sayHead}>{t.sayHead}</h1>
      </div>
      <div className={styles.actions}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="give-answer-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        <Button
          variant="primary"
          size="xl"
          icon="check"
          full
          data-testid="give-answer"
          disabled={sending}
          onClick={() => send(EMPTY_ANSWER)}
        >
          {t.sayDone}
        </Button>
      </div>
    </>
  );
};

export const TypeScreen = ({ t, playerKey, position, turnKey, clock, tokens }: TypeProps): ReactNode => {
  const [draft] = useState(() => loadDraft(turnKey));
  const [title, setTitle] = useState(draft.title);
  const [artist, setArtist] = useState(draft.artist);
  const { sending, problem, send } = useGiveAnswer(playerKey, position, 'type', turnKey);
  const titleField = useRef<HTMLInputElement>(null);

  useEffect(() => titleField.current?.focus({ preventScroll: true }), []);

  useEffect(() => saveDraft(turnKey, { title, artist }), [turnKey, title, artist]);

  return (
    <>
      <div className={styles.head} data-testid="type-screen">
        <div className={styles.headText}>
          <h1 className={styles.headTitle}>{t.typeHead}</h1>
          {tokens < MAX_TOKENS && <span className={styles.headSub}>{t.typeSub}</span>}
        </div>
        {clock && <AnswerStepRing clock={clock} />}
      </div>
      <div className={styles.fields}>
        <Input
          ref={titleField}
          data-testid="answer-title"
          label={t.titleLabel}
          size="lg"
          type="text"
          value={title}
          maxLength={ANSWER_MAX_LENGTH}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={sending}
          enterKeyHint="next"
          onChange={(event) => setTitle(event.target.value)}
        />
        <Input
          data-testid="answer-artist"
          label={t.artistLabel}
          size="lg"
          type="text"
          value={artist}
          maxLength={ANSWER_MAX_LENGTH}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={sending}
          enterKeyHint="done"
          onChange={(event) => setArtist(event.target.value)}
        />
      </div>
      <div className={styles.actions}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="give-answer-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        <Button
          variant="primary"
          size="xl"
          icon="check"
          full
          data-testid="give-answer"
          disabled={sending}
          onClick={() => send({ title, artist })}
        >
          {sending ? t.answerSending : t.typeSend}
        </Button>
      </div>
    </>
  );
};
