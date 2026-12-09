import type { ReactNode } from 'react';

import { LANGS, type Lang } from '../shared/i18n';
import styles from './LangSwitch.module.css';

type LangSwitchProps = { lang: Lang; onChange: (lang: Lang) => void; label: string };

/**
 * PL / EN toggle of the phone.
 * @param props - Current language, change handler and the group label.
 * @returns the toggle.
 */
export const LangSwitch = ({ lang, onChange, label }: LangSwitchProps): ReactNode => (
  <div role="group" aria-label={label} className={styles.switch}>
    {LANGS.map((option) => (
      <button
        key={option}
        type="button"
        aria-pressed={option === lang}
        className={styles.option}
        onClick={() => onChange(option)}
        data-testid={`lang-${option}`}
      >
        {option.toUpperCase()}
      </button>
    ))}
  </div>
);
