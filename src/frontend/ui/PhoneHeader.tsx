import type { ReactNode } from 'react';

import { DICTIONARY, LANGS, type Lang } from '../shared/i18n';
import { useFullscreen } from '../shared/useFullscreen';
import { Button } from './Button';
import { Logo } from './Logo';
import styles from './PhoneHeader.module.css';
import { Segmented } from './Segmented';

export type PhoneHeaderProps = {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  /** Opens the rules; without it there is no info button (the join screen). */
  onInfo?: () => void;
};

const OPTIONS = LANGS.map((lang) => ({ value: lang, label: lang.toUpperCase() }));

/**
 * The top bar of every phone screen (canvas `UI-PhoneHeader`): logo, PL / EN switch, the rules button and full screen
 * (white while it is on; not shown where the browser has no Fullscreen API).
 * The language switch is 44 px high on every screen: the phone layout rule (touch targets) wins over the canvas's smaller
 * compact switch for the join screen.
 * @param props - Language, its handler and the rules handler.
 * @returns the header.
 */
export const PhoneHeader = ({ lang, onLangChange, onInfo }: PhoneHeaderProps): ReactNode => {
  const t = DICTIONARY[lang];
  const fullscreen = useFullscreen();
  return (
    <header className={styles.header}>
      <Logo size="sm" />
      <div className={styles.end}>
        <Segmented options={OPTIONS} value={lang} onChange={onLangChange} aria-label={t.langGroup} size="lg" />
        {onInfo && (
          <Button
            variant="surface"
            shape="pill"
            icon="info"
            aria-label={t.rulesOpen}
            data-testid="rules-open"
            onClick={onInfo}
          />
        )}
        {fullscreen.supported && (
          <Button
            variant={fullscreen.active ? 'inverse' : 'surface'}
            shape="pill"
            icon={fullscreen.active ? 'minimize' : 'maximize'}
            aria-label={t.fullscreen}
            pressed={fullscreen.active}
            data-testid="fullscreen-toggle"
            onClick={fullscreen.toggle}
          />
        )}
      </div>
    </header>
  );
};
