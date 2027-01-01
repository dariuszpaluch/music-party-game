import type { CSSProperties, ReactNode } from 'react';

import type { GameSettings } from '../../shared/game';
import { buildRules } from '../shared/rules';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import { Intro } from './Intro';
import styles from './RulesScreen.module.css';
import { useTvText } from './tvLang';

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
}): ReactNode => {
  const t = useTvText();

  return (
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
        {buildRules(t.lang, settings.times, target).map((rule) => (
          <li key={rule.title} className={styles.rule} style={{ '--accent': rule.color } as CSSProperties}>
            <div className={styles.ruleHead}>
              <span className={styles.tile}>
                <Icon name={rule.icon} size={26} />
              </span>
              <h2 className={styles.ruleTitle}>{rule.title}</h2>
            </div>
            <p className={styles.ruleText}>{rule.text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
};

/** The scenes of the Intro, played once. It starts no game. `onEnd` runs after the last scene and on the button. */
export const RulesAnimation = ({
  settings,
  target,
  onEnd,
}: {
  settings: GameSettings;
  target: number;
  onEnd: () => void;
}): ReactNode => {
  const t = useTvText();

  return (
    <Intro settings={settings} target={target} onEnd={onEnd}>
      <Button variant="primary" data-testid="intro-back-to-rules" onClick={onEnd}>
        {t.introBackToRules}
      </Button>
    </Intro>
  );
};
