import { useEffect, useRef, useState, type ReactNode } from 'react';

import { DICTIONARY } from '../../shared/i18n';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import styles from './FullscreenCard.module.css';

const t = DICTIONARY.pl;
const LEFT_KEY = 'music-party:fullscreen-left';

const wasLeft = (): boolean => {
  try {
    return sessionStorage.getItem(LEFT_KEY) === '1';
  } catch {
    return false;
  }
};

/** Call it where the phone screen is always mounted, so a leave on any screen counts. */
export const useFullscreenLeft = (active: boolean): boolean => {
  const [left, setLeft] = useState(wasLeft);
  const wasActive = useRef(active);
  useEffect(() => {
    if (wasActive.current && !active) {
      setLeft(true);

      try {
        sessionStorage.setItem(LEFT_KEY, '1');
      } catch {}
    }

    wasActive.current = active;
  }, [active]);

  return left;
};

export const FullscreenCard = ({
  texts,
  onEnable,
}: {
  texts: Pick<typeof t, 'fullscreenCardTitle' | 'fullscreenCardLead' | 'fullscreenEnable'>;
  onEnable: () => void;
}): ReactNode => (
  <div className={styles.card} role="dialog" aria-labelledby="fs-title" data-testid="fullscreen-card">
    <span className={styles.icon}>
      <Icon name="maximize" size={18} strokeWidth={2.2} />
    </span>
    <span className={styles.text}>
      <b id="fs-title">{texts.fullscreenCardTitle}</b>
      <span className={styles.lead}>{texts.fullscreenCardLead}</span>
    </span>
    <Button variant="primary" data-testid="fullscreen-card-enable" onClick={onEnable}>
      {texts.fullscreenEnable}
    </Button>
  </div>
);
