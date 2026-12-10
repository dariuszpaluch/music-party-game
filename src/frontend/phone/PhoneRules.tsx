import type { CSSProperties, ReactNode } from 'react';

import type { GameSettings } from '../../shared/game';
import type { Lang } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { buildRules } from '../shared/rules';
import styles from './PhoneRules.module.css';

/**
 * The rules on the phone (docs/mockups/Phone-Rules.dc.html): a list of cards under a header with a back arrow.
 * @param props - Language, the game times and target (the defaults while the phone does not know them), the label of
 * the back arrow and the heading, and what the arrow does.
 * @returns the rules page.
 */
export const PhoneRules = ({
  lang,
  times,
  target,
  title,
  backLabel,
  onBack,
}: {
  lang: Lang;
  times: GameSettings['times'];
  target: number;
  title: string;
  backLabel: string;
  onBack: () => void;
}): ReactNode => (
  <section className={styles.rules} data-testid="phone-rules">
    <header className={styles.header}>
      <button type="button" className={styles.back} aria-label={backLabel} data-testid="rules-back" onClick={onBack}>
        <Icon name="arrow-left" size={20} strokeWidth={2.4} />
      </button>
      <h1 className={styles.title}>{title}</h1>
    </header>
    <ol className={styles.list}>
      {buildRules(lang, times, target).map((rule) => (
        <li key={rule.title} className={styles.rule} style={{ '--accent': rule.color } as CSSProperties}>
          <span className={styles.tile}>
            <Icon name={rule.icon} size={20} />
          </span>
          <div className={styles.text}>
            <h2 className={styles.ruleTitle}>{rule.title}</h2>
            <p className={styles.ruleText}>{rule.text}</p>
          </div>
        </li>
      ))}
    </ol>
  </section>
);
