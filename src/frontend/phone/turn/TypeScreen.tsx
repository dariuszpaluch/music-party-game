import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ANSWER_MAX_LENGTH, MAX_TOKENS } from '../../../shared/game';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { loadDraft, saveDraft } from '../draft';
import { AnswerStepRing } from './AnswerStepRing';
import styles from './AnswerStepScreen.module.css';
import { useGiveAnswer, type AnswerProps } from './useGiveAnswer';

type TypeProps = AnswerProps & {
  tokens: number;
};

export const TypeScreen = ({ t, playerKey, position, cardKey, clock, tokens }: TypeProps): ReactNode => {
  const [draft] = useState(() => loadDraft(cardKey));
  const [title, setTitle] = useState(draft.title);
  const [artist, setArtist] = useState(draft.artist);
  const { sending, problem, send } = useGiveAnswer(playerKey, position, 'type', cardKey);
  const titleField = useRef<HTMLInputElement>(null);

  useEffect(() => titleField.current?.focus({ preventScroll: true }), []);

  useEffect(() => saveDraft(cardKey, { title, artist }), [cardKey, title, artist]);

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
