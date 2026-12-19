import type { ReactNode } from 'react';

import { DICTIONARY, LANGS, type Lang } from '../shared/i18n';
import { Segmented } from './Segmented';

const OPTIONS = LANGS.map((lang) => ({ value: lang, label: lang.toUpperCase() }));

/** The PL / EN switch of the phone and the TV. */
export const LangSwitch = ({
  lang,
  onChange,
  className,
}: {
  lang: Lang;
  onChange: (lang: Lang) => void;
  className?: string;
}): ReactNode => (
  <Segmented
    options={OPTIONS}
    value={lang}
    onChange={onChange}
    aria-label={DICTIONARY[lang].langGroup}
    size="lg"
    className={className}
  />
);
