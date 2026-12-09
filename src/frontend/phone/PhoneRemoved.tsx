import type { ReactNode } from 'react';

import type { Dictionary } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import styles from './PhoneRemoved.module.css';

/**
 * The phone of a player the host removed: says so and offers to join again (the join form, as a new seat).
 * @param props - Texts and what "Dołącz ponownie" does.
 * @returns the screen.
 */
export const PhoneRemoved = ({ t, onRejoin }: { t: Dictionary; onRejoin: () => void }): ReactNode => (
  <section className={styles.removed} data-testid="phone-removed">
    <div className={styles.intro}>
      <span className={styles.badge}>
        <Icon name="user-minus" size={28} strokeWidth={2.5} />
      </span>
      <h1 className={styles.title}>{t.removedTitle}</h1>
      <p className={styles.lead}>{t.removedLead}</p>
    </div>
    <button type="button" className={styles.rejoin} data-testid="rejoin" onClick={onRejoin}>
      {t.rejoin}
    </button>
  </section>
);
