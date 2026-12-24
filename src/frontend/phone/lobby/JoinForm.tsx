import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';

import { rollAvatar, type AvatarId } from '../../../shared/avatars';
import { NAME_MAX_LENGTH, type JoinedPlayer } from '../../../shared/game';
import type { Dictionary, JoinProblem } from '../../shared/i18n';
import { shapeName } from '../../shared/name';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { JoinFailure, fetchTakenAvatars, joinGame } from '../api';
import { AvatarGrid } from './AvatarGrid';
import styles from './JoinForm.module.css';
import { scrollDistance } from './scrollDistance';
import { useVisibleArea } from './useVisibleArea';

const KEYBOARD_MIN_PX = 120;
const VIEW_MARGIN_PX = 40;

type JoinFormProps = { t: Dictionary; onJoined: (joinedPlayer: JoinedPlayer) => void };

export const JoinForm = ({ t, onJoined }: JoinFormProps): ReactNode => {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<AvatarId>();
  const [firstAvatar, setFirstAvatar] = useState<AvatarId>();
  const [isAvatarChosen, setIsAvatarChosen] = useState(false);
  const [taken, setTaken] = useState<AvatarId[]>([]);
  const [problem, setProblem] = useState<JoinProblem>();
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLDivElement>(null);
  const avatarsRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const { height, coveredBottom } = useVisibleArea();
  const lastHeight = useRef(height);

  const scrollAboveBar = (element: Element | null | undefined): void => {
    if (!element || !barRef.current) {
      return;
    }

    const top = (window.visualViewport?.offsetTop ?? 0) + VIEW_MARGIN_PX;
    const bottom = barRef.current.getBoundingClientRect().top - VIEW_MARGIN_PX;
    window.scrollBy(0, scrollDistance(element, { top, bottom }));
  };

  useEffect(() => {
    if (problem && !busy) {
      scrollAboveBar(nameRef.current);
    }
  }, [problem, busy]);

  useEffect(() => {
    const isKeyboardOpened = lastHeight.current - height >= KEYBOARD_MIN_PX;
    lastHeight.current = height;

    if (isKeyboardOpened && nameRef.current?.contains(document.activeElement)) {
      scrollAboveBar(nameRef.current);
    }
  }, [height]);

  useEffect(() => {
    if (isAvatarChosen) {
      scrollAboveBar(avatarsRef.current?.querySelector('[aria-pressed="true"]'));
    }
  }, [avatar, isAvatarChosen]);

  const refreshTaken = (): Promise<{ now: AvatarId[]; free?: AvatarId }> =>
    fetchTakenAvatars().then((now) => {
      const free = avatar && !now.includes(avatar) ? avatar : rollAvatar(now, undefined);
      setTaken(now);
      setAvatar(free);
      setFirstAvatar((first) => first ?? free);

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
        </div>
        <section ref={avatarsRef} className={styles.avatars} aria-labelledby="avatar-title">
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
          <AvatarGrid
            t={t}
            labelledBy="avatar-title"
            first={firstAvatar}
            chosen={avatar}
            taken={taken}
            onChoose={chooseAvatar}
          />
        </section>
      </form>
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
