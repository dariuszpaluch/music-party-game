import { useId, useState, type FormEvent, type ReactNode } from 'react';

import { NAME_MAX_LENGTH, type Seat } from '../../shared/game';
import type { Dictionary, JoinProblem } from '../shared/i18n';
import { joinGame, JoinFailure } from './api';
import styles from './JoinForm.module.css';

type JoinFormProps = { t: Dictionary; onJoined: (seat: Seat) => void };

/**
 * Phone - join (docs/mockups/Phone-Join.dc.html): type a name, get a seat. The server checks the name.
 * @param props - Texts and what to do with the new seat.
 * @returns the form.
 */
export const JoinForm = ({ t, onJoined }: JoinFormProps): ReactNode => {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<JoinProblem>();
  const [busy, setBusy] = useState(false);
  const errorId = useId();

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    joinGame(name)
      .then(onJoined)
      .catch((error: unknown) => {
        setProblem(error instanceof JoinFailure ? error.problem : 'failed');
        setBusy(false);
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
        <input
          id="name"
          className={styles.input}
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={NAME_MAX_LENGTH}
          autoComplete="given-name"
          enterKeyHint="go"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? errorId : undefined}
          data-testid="name-input"
        />
        {problem && (
          <p id={errorId} className={styles.error} role="alert" data-testid="join-error">
            {t.joinErrors[problem]}
          </p>
        )}
      </div>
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
