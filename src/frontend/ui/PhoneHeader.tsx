import type { ReactNode } from 'react';

import { DICTIONARY, type Lang } from '../shared/i18n';
import { useFullscreen } from '../shared/useFullscreen';
import { Button } from './Button';
import { LangSwitch } from './LangSwitch';
import { Logo } from './Logo';
import styles from './PhoneHeader.module.css';

export type PhoneHeaderProps = {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  langSwitch?: boolean;
  /** Without it there is no info button. */
  onInfo?: () => void;
  compact?: boolean;
};

export const PhoneHeader = ({
  lang,
  onLangChange,
  langSwitch = false,
  onInfo,
  compact = false,
}: PhoneHeaderProps): ReactNode => {
  const t = DICTIONARY[lang];
  const fullscreen = useFullscreen();

  return (
    <header className={[styles.header, compact && styles.compact].filter(Boolean).join(' ')}>
      <Logo size="sm" />
      <div className={styles.end}>
        {langSwitch && (
          <LangSwitch lang={lang} onChange={onLangChange} className={compact ? styles.compactSwitch : undefined} />
        )}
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
