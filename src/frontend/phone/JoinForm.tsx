import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

import { AVATARS, rollAvatar, type AvatarId } from '../../shared/avatars';
import { NAME_MAX_LENGTH, START_TOKENS, type Seat } from '../../shared/game';
import type { Dictionary, JoinProblem } from '../shared/i18n';
import { shapeName } from '../shared/name';
import { PlayerAvatar } from '../shared/PlayerAvatar';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Input } from '../ui/Input';
import { Tokens } from '../ui/Tokens';
import { JoinFailure, fetchTakenAvatars, joinGame } from './api';
import styles from './JoinForm.module.css';

type JoinFormProps = { t: Dictionary; onJoined: (seat: Seat) => void };

/**
 * Phone - join (docs/mockups/Phone-Join.dc.html): type a name, pick an avatar, get a seat. The server checks both.
 * @param props - Texts and what to do with the new seat.
 * @returns the form.
 */
export const JoinForm = ({ t, onJoined }: JoinFormProps): ReactNode => {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<AvatarId>();
  // False while the pick is only the form's own random start: it may change at the join without asking
  const [chosen, setChosen] = useState(false);
  const [taken, setTaken] = useState<AvatarId[]>([]);
  const [problem, setProblem] = useState<JoinProblem>();
  const [busy, setBusy] = useState(false);

  /**
   * Reads who holds which avatar and moves the pick off a taken one.
   * @returns the taken avatars and the avatar to join with.
   */
  const refreshTaken = (): Promise<{ now: AvatarId[]; pick?: AvatarId }> =>
    fetchTakenAvatars().then((now) => {
      const pick = avatar && !now.includes(avatar) ? avatar : rollAvatar(now, undefined);
      setTaken(now);
      setAvatar(pick);
      return { now, pick };
    });
  useEffect(() => {
    void refreshTaken();
    // Once, when the form opens
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickAvatar = (next: AvatarId | undefined): void => {
    setAvatar(next);
    setChosen(true);
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    // Another phone may have taken the pick since the list was read: look again before the join
    void refreshTaken().then(({ pick }) => {
      if (chosen && pick !== avatar) {
        setProblem('avatar-taken');
        setBusy(false);
        return;
      }
      joinGame(name, pick)
        .then(onJoined)
        .catch((error: unknown) => {
          setProblem(error instanceof JoinFailure ? error.problem : 'failed');
          setBusy(false);
        });
    });
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.intro}>
        <h1 className={styles.title}>{t.joinTitle}</h1>
        <p className={styles.lead}>{t.joinLead}</p>
      </div>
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
            onClick={() => pickAvatar(rollAvatar(taken, avatar))}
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
                onClick={() => pickAvatar(id)}
              >
                <PlayerAvatar avatar={id} className={styles.avatarImage} />
                {picked && (
                  <span className={styles.check}>
                    <Icon name="check" size={12} strokeWidth={3.5} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <span className={styles.avatarsHint}>{t.avatarHint}</span>
      </section>
      <div className={styles.startBox}>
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
      <Button
        type="submit"
        variant="primary"
        size="xl"
        full
        className={styles.join}
        disabled={busy}
        data-testid="join-button"
      >
        {t.joinButton}
      </Button>
    </form>
  );
};
