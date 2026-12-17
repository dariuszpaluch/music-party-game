import { useId, type ReactNode } from 'react';

import { MAX_TOKENS, type PublicPlayer } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { Tokens } from '../ui/Tokens';
import styles from './MeBar.module.css';

/** Screen readers get the name and "Masz 4 karty i 2 z 5 żetonów". */
export const MeBar = ({
  t,
  me,
  onOpen,
  disabled = false,
}: {
  t: Dictionary;
  me: PublicPlayer;
  onOpen: (opener: HTMLButtonElement) => void;
  /** The tap does nothing (the timeline would cover a task with a running clock). The bar stays visible. */
  disabled?: boolean;
}): ReactNode => {
  const hintId = useId();
  const cards = me.timeline.length;

  return (
    <>
      <span id={hintId} hidden>
        {t.dockTimeline}
      </span>
      <button
        type="button"
        className={styles.bar}
        aria-describedby={hintId}
        disabled={disabled}
        data-testid="me-bar"
        onClick={(event) => onOpen(event.currentTarget)}
      >
        <Avatar avatar={me.avatar} name={me.name} color={me.color} size={40} />
        <span className={styles.name}>{me.name}</span>
        <span role="img" aria-label={t.meBar(cards, me.tokens, MAX_TOKENS)}>
          <span className={styles.counts} aria-hidden="true">
            <span className={styles.cards}>
              <Icon name="song-card" size={20} />
              {cards}
            </span>
            <Tokens count={me.tokens} size="md" lang={t.lang} />
          </span>
        </span>
      </button>
    </>
  );
};
