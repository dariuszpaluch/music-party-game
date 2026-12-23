import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';

import { HostControlsContext } from '../hostControls/hostControls';
import { DICTIONARY, useLang } from '../shared/i18n';
import { jsonPost, sendRequest } from '../shared/postAction';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import styles from './TvGate.module.css';
import { tvHost } from './tvHost';
import { TV_LANG_KEY, TvLangContext, useTvText } from './tvLang';
import { TvScreen } from './TvScreen';

const HTTP_UNAUTHORIZED = 401;
const KEY_PROBLEMS = DICTIONARY.pl.hostKeyProblems;

type KeyProblem = keyof typeof KEY_PROBLEMS;
const KEY_PROBLEM_CODES = Object.keys(KEY_PROBLEMS) as KeyProblem[];

const sendKey = (key: string): Promise<KeyProblem | null> =>
  sendRequest('/api/host-key', jsonPost({ key }), KEY_PROBLEM_CODES);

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
  const hostControls = useMemo(() => ({ t: DICTIONARY[lang], sender: tvHost }), [lang]);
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
      <HostControlsContext.Provider value={hostControls}>
        {state === 'locked' ? <KeyForm onUnlocked={() => setState('open')} /> : <TvScreen />}
      </HostControlsContext.Provider>
    </TvLangContext.Provider>
  );
};
