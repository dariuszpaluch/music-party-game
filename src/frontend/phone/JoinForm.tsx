import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';

import { AVATARS, rollAvatar, type AvatarId } from '../../shared/avatars';
import { NAME_MAX_LENGTH, type Seat } from '../../shared/game';
import type { Dictionary, JoinProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { shapeName } from '../shared/name';
import { PlayerAvatar } from '../shared/PlayerAvatar';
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
  const errorId = useId();
  const countId = useId();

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
      <div className={styles.field}>
        <label htmlFor="name" className={styles.label}>
          {t.nameLabel}
        </label>
        <div className={styles.inputBox}>
          <input
            id="name"
            className={styles.input}
            type="text"
            value={name}
            onChange={(event) => setName(shapeName(event.target.value))}
            placeholder={t.namePlaceholder}
            autoComplete="given-name"
            enterKeyHint="go"
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${countId} ${errorId}` : countId}
            data-testid="name-input"
          />
          <span
            id={countId}
            className={[...name].length >= NAME_MAX_LENGTH ? `${styles.count} ${styles.countFull}` : styles.count}
            data-testid="name-count"
          >
            {[...name].length} / {NAME_MAX_LENGTH}
          </span>
        </div>
        {problem && (
          <p id={errorId} className={styles.error} role="alert" data-testid="join-error">
            {t.joinErrors[problem]}
          </p>
        )}
      </div>
      <section className={styles.avatars} aria-labelledby="avatar-title">
        <div className={styles.avatarsHead}>
          <h2 id="avatar-title" className={styles.avatarsTitle}>
            {t.avatarTitle}
          </h2>
          <button
            type="button"
            className={styles.roll}
            data-testid="avatar-roll"
            onClick={() => pickAvatar(rollAvatar(taken, avatar))}
          >
            <Icon name="dice-5" size={18} />
            {t.avatarRoll}
          </button>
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
            <span className={styles.token} />
            <span className={`${styles.token} ${styles.secondToken}`} />
            {t.twoTokens}
          </span>
        </div>
      </div>
      <button type="submit" className={styles.join} disabled={busy} data-testid="join-button">
        {t.joinButton}
      </button>
    </form>
  );
};
