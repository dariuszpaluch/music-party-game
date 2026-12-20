import { createContext, useContext } from 'react';

import { DICTIONARY, type Dictionary, type Lang } from '../shared/i18n';

export const TV_LANG_KEY = 'music-party-tv-lang';

/** The language the host chose for the TV. `TvGate` provides it. */
export const TvLangContext = createContext<{ lang: Lang; setLang: (lang: Lang) => void }>({
  lang: 'pl',
  setLang: () => undefined,
});

/** The TV texts in the chosen language. */
export const useTvText = (): Dictionary => DICTIONARY[useContext(TvLangContext).lang];
