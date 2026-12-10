import { useState, type ReactNode } from 'react';

import { DICTIONARY } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import styles from './FullscreenCard.module.css';

const t = DICTIONARY.pl;
const DISMISSED_KEY = 'music-party:fullscreen-card-closed';

/** The device remembers that the guest closed the card; storage may be blocked, then the card just comes back. */
const wasDismissed = (): boolean => {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
};

/**
 * The offer to play in full screen on the join screen (docs/mockups/Phone-Join.dc.html). Closing it is remembered on
 * this device.
 * @param props - The text dictionary and the full screen toggle.
 * @returns the card, or nothing after it was closed.
 */
export const FullscreenCard = ({
  texts,
  onEnable,
}: {
  texts: Pick<typeof t, 'fullscreenCardTitle' | 'fullscreenCardLead' | 'fullscreenEnable' | 'fullscreenLater'>;
  onEnable: () => void;
}): ReactNode => {
  const [closed, setClosed] = useState(wasDismissed);
  if (closed) return null;

  const close = (): void => {
    setClosed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Not remembered: the card shows again next time
    }
  };

  return (
    <div className={styles.card} role="dialog" aria-labelledby="fs-title" data-testid="fullscreen-card">
      <span className={styles.icon}>
        <Icon name="maximize" size={18} strokeWidth={2.2} />
      </span>
      <span className={styles.text}>
        <b id="fs-title">{texts.fullscreenCardTitle}</b>
        <span className={styles.lead}>{texts.fullscreenCardLead}</span>
      </span>
      <button type="button" className={styles.enable} data-testid="fullscreen-card-enable" onClick={onEnable}>
        {texts.fullscreenEnable}
      </button>
      <button
        type="button"
        className={styles.close}
        aria-label={texts.fullscreenLater}
        data-testid="fullscreen-card-close"
        onClick={close}
      >
        <Icon name="x" size={18} strokeWidth={2.2} />
      </button>
    </div>
  );
};
