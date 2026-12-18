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
  langSwitch?: boolean;
  /** Without it there is no info button. */
  onInfo?: () => void;
  compact?: boolean;
};

const OPTIONS = LANGS.map((lang) => ({ value: lang, label: lang.toUpperCase() }));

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
          <Segmented
            options={OPTIONS}
            value={lang}
            onChange={onLangChange}
            aria-label={t.langGroup}
            size="lg"
            className={compact ? styles.compactSwitch : undefined}
          />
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
