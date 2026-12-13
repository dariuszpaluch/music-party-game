import type { ReactNode } from 'react';

import { SKIP_COST } from '../../shared/game';
import { DICTIONARY, type Lang } from '../shared/i18n';
import { Button, type ButtonProps } from './Button';
import styles from './SkipButton.module.css';
import { Tokens } from './Tokens';

export type SkipButtonProps = Omit<
  ButtonProps,
  'children' | 'variant' | 'size' | 'icon' | 'full' | 'aria-label' | 'title'
> & {
  /** The language of the texts (default `pl`). */
  lang?: Lang;
};

/**
 * "Pomiń" on my turn (canvas `UI-SkipButton`, `DS-TurnBar`): a 56 px gold tonal button that fills its cell, with the
 * token cost as a badge on its corner. The screen sets `disabled` when I have no token. Native button props
 * (`onClick`, `disabled`, `data-testid`) go to the button; `className` goes to the wrapper (place it in a grid cell).
 * @param props - Language and native button props.
 * @returns the button with its badge.
 */
export const SkipButton = ({ lang = 'pl', disabled, className, ...rest }: SkipButtonProps): ReactNode => {
  const t = DICTIONARY[lang];
  return (
    <span className={[styles.wrap, disabled && styles.off, className].filter(Boolean).join(' ')}>
      <Button
        {...rest}
        variant="gold"
        size="xl"
        icon="skip-forward"
        full
        disabled={disabled}
        aria-label={t.skipLabel(SKIP_COST)}
        title={t.skipTitle}
        className={styles.skip}
      >
        {t.skipShort}
      </Button>
      {/* Lets taps through to the button; the button name already says the cost */}
      <span className={styles.badge} aria-hidden="true">
        <Tokens count={SKIP_COST} max={SKIP_COST} size="sm" lang={lang} />
        {SKIP_COST}
      </span>
    </span>
  );
};
