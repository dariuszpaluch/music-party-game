import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { HostControlsContext } from '../hostControls/hostControls';
import { DICTIONARY, useLang } from '../shared/i18n';
import { KeyForm } from './KeyForm';
import { tvHost } from './tvHost';
import { TV_LANG_KEY, TvLangContext } from './tvLang';
import { TvScreen } from './TvScreen';

const HTTP_UNAUTHORIZED = 401;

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
