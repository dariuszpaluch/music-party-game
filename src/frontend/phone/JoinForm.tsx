import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';

import { AVATARS, rollAvatar, type AvatarId } from '../../shared/avatars';
import { NAME_MAX_LENGTH, START_TOKENS, type JoinedPlayer } from '../../shared/game';
import type { Dictionary, JoinProblem } from '../shared/i18n';
import { shapeName } from '../shared/name';
import { PlayerAvatar } from '../shared/PlayerAvatar';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Tokens } from '../ui/Tokens';
import { JoinFailure, fetchTakenAvatars, joinGame } from './api';
import styles from './JoinForm.module.css';
import { useVisibleArea } from './useVisibleArea';

/** A lower screen by at least this much is a keyboard. The address bar of a browser is about 60 px. */
const KEYBOARD_MIN_PX = 120;
/** Keeps the name field out of the shadow of the bar. */
const NAME_MARGIN_PX = 40;

type JoinFormProps = { t: Dictionary; onJoined: (joinedPlayer: JoinedPlayer) => void };

export const JoinForm = ({ t, onJoined }: JoinFormProps): ReactNode => {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<AvatarId>();
  const [isAvatarChosen, setIsAvatarChosen] = useState(false);
  const [taken, setTaken] = useState<AvatarId[]>([]);
  const [problem, setProblem] = useState<JoinProblem>();
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const { height, coveredBottom } = useVisibleArea();
  const lastHeight = useRef(height);

  /** Not `scrollIntoView`: it does not know about the bar or the iOS keyboard. */
  const scrollToName = (): void => {
    if (!nameRef.current || !barRef.current) {
      return;
    }

    const field = nameRef.current.getBoundingClientRect();
    const above = field.top - NAME_MARGIN_PX - (window.visualViewport?.offsetTop ?? 0);
    const below = field.bottom + NAME_MARGIN_PX - barRef.current.getBoundingClientRect().top;

    if (above < 0 || below > 0) {
      window.scrollBy(0, below > 0 ? below : above);
    }
  };

  useEffect(() => {
    if (problem && !busy) {
      scrollToName();
    }
  }, [problem, busy]);

  useEffect(() => {
    const isKeyboardOpened = lastHeight.current - height >= KEYBOARD_MIN_PX;
    lastHeight.current = height;

    if (isKeyboardOpened && nameRef.current?.contains(document.activeElement)) {
      scrollToName();
    }
  }, [height]);

  const refreshTaken = (): Promise<{ now: AvatarId[]; free?: AvatarId }> =>
    fetchTakenAvatars().then((now) => {
      const free = avatar && !now.includes(avatar) ? avatar : rollAvatar(now, undefined);
      setTaken(now);
      setAvatar(free);

      return { now, free };
    });
  useEffect(() => {
    void refreshTaken();
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chooseAvatar = (next: AvatarId | undefined): void => {
    setAvatar(next);
    setIsAvatarChosen(true);
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();

    if (busy) {
      return;
    }

    setBusy(true);
    void refreshTaken().then(({ free }) => {
      if (isAvatarChosen && free !== avatar) {
        setProblem('avatar-taken');
        setBusy(false);

        return;
      }

      joinGame(name, free)
        .then(onJoined)
        .catch((error: unknown) => {
          setProblem(error instanceof JoinFailure ? error.problem : 'failed');
          setBusy(false);
        });
    });
  };

  return (
    <>
      <form id="join" className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.intro}>
          <h1 className={styles.title}>{t.joinTitle}</h1>
          <p className={styles.lead}>{t.joinLead}</p>
        </div>
        <div ref={nameRef}>
          <Input
            id="name"
            size="lg"
            counter
            maxLength={NAME_MAX_LENGTH}
            aria-label={t.nameLabel}
            value={name}
            onChange={(event) => setName(shapeName(event.target.value))}
            placeholder={t.namePlaceholder}
            autoComplete="given-name"
            enterKeyHint="go"
            error={problem ? t.joinErrors[problem] : undefined}
            data-testid="name-input"
          />
        </div>
        <section className={styles.avatars} aria-labelledby="avatar-title">
          <div className={styles.avatarsHead}>
            <h2 id="avatar-title" className={styles.avatarsTitle}>
              {t.avatarTitle}
            </h2>
            <Button
              variant="tonal"
              shape="pill"
              icon="dice-5"
              data-testid="avatar-roll"
              onClick={() => chooseAvatar(rollAvatar(taken, avatar))}
            >
              {t.avatarRoll}
            </Button>
          </div>
          <div className={styles.grid} role="group" aria-labelledby="avatar-title">
            {AVATARS.map((id, i) => {
              const isTaken = taken.includes(id);
              const picked = id === avatar;

              return (
                <button
                  key={id}
                  type="button"
                  className={styles.avatar}
                  aria-pressed={picked}
                  aria-label={`${t.avatarName} ${i + 1}${isTaken ? `, ${t.avatarTakenLabel}` : ''}`}
                  disabled={isTaken}
                  data-testid="avatar-option"
                  data-avatar={id}
                  onClick={() => chooseAvatar(id)}
                >
                  <PlayerAvatar avatar={id} className={styles.avatarImage} />
                </button>
              );
            })}
          </div>
          <span className={styles.avatarsHint}>{t.avatarHint}</span>
        </section>
        <div className={styles.startBox} data-testid="join-start">
          <span className={styles.startLabel}>{t.startGets}</span>
          <div className={styles.startItems}>
            <span className={styles.startItem}>
              <span className={styles.card} />
              {t.oneCard}
            </span>
            <span className={styles.startItem}>
              <Tokens count={START_TOKENS} max={START_TOKENS} size="lg" lang={t.lang} />
              {t.twoTokens}
            </span>
          </div>
        </div>
      </form>
      {/* Outside the form: a sticky bar cannot go above the top of its parent, and with a keyboard it has to */}
      <div
        ref={barRef}
        className={styles.joinBar}
        style={{ '--covered-bottom': `${coveredBottom}px` } as CSSProperties}
        data-testid="join-bar"
      >
        <Button type="submit" form="join" variant="primary" size="xl" full disabled={busy} data-testid="join-button">
          {t.joinButton}
        </Button>
      </div>
    </>
  );
};
