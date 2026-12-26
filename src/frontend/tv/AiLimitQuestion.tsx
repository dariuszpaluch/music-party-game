import type { ReactNode } from 'react';

import { Button } from '../ui/Button';
import styles from './AiLimitQuestion.module.css';
import { useTvText } from './tvLang';

export const AiLimitQuestion = ({ limit, onAskMore }: { limit: number; onAskMore: () => void }): ReactNode => {
  const t = useTvText();

  return (
    <div className={styles.question} role="alert" data-testid="ai-limit-question">
      <span>{t.aiLimitQuestion(limit)}</span>
      <Button size="sm" data-testid="ai-limit-more" onClick={onAskMore}>
        {t.aiLimitMore(limit)}
      </Button>
    </div>
  );
};
