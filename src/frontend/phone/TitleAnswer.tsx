import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ANSWER_MAX_LENGTH, MAX_TOKENS, type AnswerMode, type ClockView } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { secondsLeft, useCountdown } from '../shared/useCountdown';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Input } from '../ui/Input';
import { TimerRing } from '../ui/TimerRing';
import { clearDraft, loadDraft, saveDraft, type Draft } from './draft';
import styles from './TitleAnswer.module.css';

const TOKEN_HEADER = 'X-Player-Token';
const EMPTY_ANSWER: Draft = { title: '', artist: '' };

type AnswerProps = {
  t: Dictionary;
  token: string;
  /** The gap I confirmed. */
  gap: number;
  /** Names the turn for the draft that survives a reload. */
  turnKey: string;
  /** The title clock, or null. */
  clock: ClockView | null;
};
type TypeProps = AnswerProps & {
  /** My tokens: at the cap a good answer wins none, so the bonus line is hidden. */
  tokens: number;
};

/**
 * Sends the lock-in, one at a time. On success the live view moves the phone to the next screen, so only a refusal
 * needs handling.
 * @param token - My seat token.
 * @param gap - The gap I confirmed.
 * @param mode - The answer mode of the screen.
 * @param turnKey - Round and active player, for the draft.
 * @returns whether a send runs, why the last one was refused, and the sender.
 */
const useLockIn = (
  token: string,
  gap: number,
  mode: AnswerMode,
  turnKey: string,
): { sending: boolean; problem: GameProblem | null; send: (answer: Draft) => void } => {
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // `sending` lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);

  /** Locks in with the given answer (empty on the voice screen). */
  const send = (answer: Draft): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setProblem(null);
    clearDraft();
    void postAction('/api/player/lock-in', { gap, ...answer, mode }, { [TOKEN_HEADER]: token }).then((refused) => {
      // "Not your turn" on my screen means the live view is a moment behind: it moves on by itself
      setProblem(refused === 'not-your-turn' ? null : refused);
      // A refused lock-in leaves the turn open: the typed words are still needed
      if (refused) saveDraft(turnKey, answer);
      inFlight.current = false;
      setSending(false);
    });
  };
  return { sending, problem, send };
};

/**
 * The seconds left as a big neon number; a component of its own so the countdown re-renders only the number.
 * @param props - Texts and the title clock.
 * @returns the number.
 */
const BigSeconds = ({ t, clock }: { t: Dictionary; clock: ClockView }): ReactNode => {
  const seconds = secondsLeft(useCountdown(clock));
  return (
    <span className={styles.seconds} role="timer" aria-label={t.sayLeft(seconds)} data-testid="title-clock">
      {seconds}
    </span>
  );
};

/**
 * The 52 px blue ring of the title clock; a component of its own so the countdown re-renders only the ring.
 * @param props - The title clock.
 * @returns the ring.
 */
const TitleRing = ({ clock }: { clock: ClockView }): ReactNode => (
  <TimerRing
    size="sm"
    tone="title"
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    data-testid="title-clock"
    data-frozen={clock.frozen}
  />
);

/**
 * The title step when the host chose voice (canvas `Phone-Mini-A-say`): the seconds left as a huge neon number,
 * "mów teraz", "Powiedz głośno tytuł i wykonawcę" and "Gotowe". The host judges what was said; "Gotowe" is the
 * lock-in with no text and ends the time at once.
 * @param props - Texts, my seat token, the gap, the turn key and the title clock.
 * @returns the screen.
 */
export const SayScreen = ({ t, token, gap, turnKey, clock }: AnswerProps): ReactNode => {
  const { sending, problem, send } = useLockIn(token, gap, 'voice', turnKey);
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
          <p className={styles.problem} role="alert" data-testid="lock-in-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        <Button
          variant="primary"
          size="xl"
          icon="check"
          full
          data-testid="lock-in"
          disabled={sending}
          onClick={() => send(EMPTY_ANSWER)}
        >
          {t.sayDone}
        </Button>
      </div>
    </>
  );
};

/**
 * The title step when the host chose typing (canvas `Phone-Mini-A-type`): the question, a 52 px blue ring, the
 * fields "Tytuł" and "Wykonawca" and "Wyślij". What I typed is kept for a reload and is not sent when the time runs out.
 * @param props - Texts, my seat token, the gap, the turn key, the title clock and my tokens.
 * @returns the screen.
 */
export const TypeScreen = ({ t, token, gap, turnKey, clock, tokens }: TypeProps): ReactNode => {
  const [draft] = useState(() => loadDraft(turnKey));
  const [title, setTitle] = useState(draft.title);
  const [artist, setArtist] = useState(draft.artist);
  const { sending, problem, send } = useLockIn(token, gap, 'type', turnKey);
  const titleField = useRef<HTMLInputElement>(null);

  // `autoFocus` scrolls the page; the focus must not move the view
  useEffect(() => titleField.current?.focus({ preventScroll: true }), []);

  useEffect(() => saveDraft(turnKey, { title, artist }), [turnKey, title, artist]);

  return (
    <>
      <div className={styles.head} data-testid="type-screen">
        <div className={styles.headText}>
          <h1 className={styles.headTitle}>{t.typeHead}</h1>
          {tokens < MAX_TOKENS && <span className={styles.headSub}>{t.typeSub}</span>}
        </div>
        {clock && <TitleRing clock={clock} />}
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
          <p className={styles.problem} role="alert" data-testid="lock-in-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        <Button
          variant="primary"
          size="xl"
          icon="check"
          full
          data-testid="lock-in"
          disabled={sending}
          onClick={() => send({ title, artist })}
        >
          {sending ? t.lockInSending : t.typeSend}
        </Button>
      </div>
    </>
  );
};
