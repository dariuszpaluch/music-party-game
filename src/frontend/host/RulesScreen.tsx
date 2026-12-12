import type { CSSProperties, ReactNode } from 'react';

import type { GameSettings } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { buildRules } from '../shared/rules';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import styles from './RulesScreen.module.css';

const t = DICTIONARY.pl;

/**
 * The rules on the TV (docs/mockups/Host-Rules.dc.html): 8 cards, with "Pokaż animację" and "Wróć do gry". The times
 * in the texts are the ones of the game settings.
 * @param props - The game settings, the target cards and what the two buttons do.
 * @returns the full-screen rules.
 */
export const RulesScreen = ({
  settings,
  target,
  onAnimation,
  onClose,
}: {
  settings: GameSettings;
  target: number;
  onAnimation: () => void;
  onClose: () => void;
}): ReactNode => (
  <div className={styles.rules} role="dialog" aria-label={t.rulesTitle} data-testid="rules-screen" data-led="off">
    <header className={styles.header}>
      <h1 className={styles.title}>
        <Logo sign={false} />
        {t.rulesTitle}
      </h1>
      <div className={styles.buttons}>
        <Button variant="secondary" icon="play" data-testid="rules-animation" onClick={onAnimation}>
          {t.rulesAnimation}
        </Button>
        <Button variant="primary" data-testid="rules-close" onClick={onClose}>
          {t.rulesBackToGame}
        </Button>
      </div>
    </header>
    <ol className={styles.list}>
      {buildRules('pl', settings.times, target).map((rule) => (
        <li key={rule.title} className={styles.rule} style={{ '--accent': rule.color } as CSSProperties}>
          <span className={styles.tile}>
            <Icon name={rule.icon} size={26} />
          </span>
          <h2 className={styles.ruleTitle}>{rule.title}</h2>
          <p className={styles.ruleText}>{rule.text}</p>
        </li>
      ))}
    </ol>
  </div>
);
