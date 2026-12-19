import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';

import { DICTIONARY, useLang } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import styles from './TvGate.module.css';
import { TV_LANG_KEY, TvLangContext, useTvText } from './tvLang';
import { TvScreen } from './TvScreen';

const HTTP_UNAUTHORIZED = 401;
const KEY_PROBLEMS = DICTIONARY.pl.hostKeyProblems;

type KeyProblem = keyof typeof KEY_PROBLEMS;
const isKeyProblem = (value: unknown): value is KeyProblem => typeof value === 'string' && value in KEY_PROBLEMS;

const sendKey = async (key: string): Promise<KeyProblem | null> => {
  try {
    const res = await fetch('/api/host-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });

    if (res.ok) {
      return null;
    }

    const body = (await res.json().catch(() => ({}))) as { error?: unknown };

    return isKeyProblem(body.error) ? body.error : 'failed';
  } catch {
    return 'failed';
  }
};

const KeyForm = ({ onUnlocked }: { onUnlocked: () => void }): ReactNode => {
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

/** Shows the key form when the server has a `HOST_KEY` and this browser has no key cookie. */
export const TvGate = (): ReactNode => {
  const [lang, setLang] = useLang(TV_LANG_KEY);
  const langValue = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  const [state, setState] = useState<'checking' | 'locked' | 'open'>('checking');
  useEffect(() => {
    fetch('/api/host/session')
      .then((res) => setState(res.status === HTTP_UNAUTHORIZED ? 'locked' : 'open'))
      .catch(() => setState('open'));
  }, []);

  if (state === 'checking') {
    return null;
  }

  return (
    <TvLangContext.Provider value={langValue}>
      {state === 'locked' ? <KeyForm onUnlocked={() => setState('open')} /> : <TvScreen />}
    </TvLangContext.Provider>
  );
};
