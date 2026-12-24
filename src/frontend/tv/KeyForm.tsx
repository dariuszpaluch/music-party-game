import { useState, type FormEvent, type ReactNode } from 'react';

import { DICTIONARY } from '../shared/i18n';
import { jsonPost, sendRequest } from '../shared/postAction';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import styles from './KeyForm.module.css';
import { useTvText } from './tvLang';

const KEY_PROBLEMS = DICTIONARY.pl.hostKeyProblems;

type KeyProblem = keyof typeof KEY_PROBLEMS;
const KEY_PROBLEM_CODES = Object.keys(KEY_PROBLEMS) as KeyProblem[];

const sendKey = (key: string): Promise<KeyProblem | null> =>
  sendRequest('/api/host-key', jsonPost({ key }), KEY_PROBLEM_CODES);

export const KeyForm = ({ onUnlocked }: { onUnlocked: () => void }): ReactNode => {
  const [key, setKey] = useState('');
  const [problem, setProblem] = useState<KeyProblem>();
  const t = useTvText();

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void sendKey(key).then((next) => (next ? setProblem(next) : onUnlocked()));
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <h1 className={styles.title}>{t.hostKeyTitle}</h1>
      <p className={styles.lead}>{t.hostKeyLead}</p>
      <Input
        type="password"
        size="lg"
        aria-label={t.hostKeyLabel}
        value={key}
        onChange={(event) => setKey(event.target.value)}
        autoComplete="current-password"
        error={problem ? t.hostKeyProblems[problem] : undefined}
        data-testid="host-key-input"
      />
      <Button type="submit" size="lg" data-testid="host-key-submit">
        {t.hostKeyButton}
      </Button>
    </form>
  );
};
