import { useEffect, useRef, useState, type ReactNode } from 'react';

import { DICTIONARY } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import styles from './FullscreenCard.module.css';

const t = DICTIONARY.pl;
const LEFT_KEY = 'music-party:fullscreen-left';

/** Whether the guest has left full screen in this browser session; storage may be blocked, then only this page knows. */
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
      } catch {
        // Not remembered: the state above keeps it for this page
      }
    }

    wasActive.current = active;
  }, [active]);

  return left;
};

/** No close button: the phone screen hides it in full screen and, after the guest leaves full screen once, for the rest of the session. */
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
