import { useId, type ReactNode } from 'react';

import { TRADE_COST, type PublicPlayer } from '../../shared/game';
import { DICTIONARY, type Lang } from '../shared/i18n';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Icon } from './Icon';
import styles from './PlayerDock.module.css';
import { Tokens } from './Tokens';

export type PlayerDockProps = {
  /** My seat: avatar, tokens and cards. */
  player: PublicPlayer;
  /** A tap on the left part: show my timeline. */
  onShowTimeline: () => void;
  /** A tap on "Wymień" (on from 3 tokens). */
  onTrade: () => void;
  /** Another reason to switch "Wymień" off, e.g. the game is paused or a request is on its way. */
  tradeDisabled?: boolean;
  /** My steal won: lime outline and glow. */
  win?: boolean;
  /** The language of the texts (default `pl`). */
  lang?: Lang;
  className?: string;
};

/**
 * My dock in someone else's turn (canvas `UI-PlayerDock`, `DS-PlayerDock`): my avatar, "Ty", tokens, "N żetony · M kart"
 * and a chevron in one button that opens my timeline, and "Wymień" (`data-testid="trade"`), on from 3 tokens.
 * @param props - My seat, the two callbacks, the extra off switch of "Wymień", the win outline and the language.
 * @returns the dock.
 */
export const PlayerDock = ({
  player,
  onShowTimeline,
  onTrade,
  tradeDisabled = false,
  win = false,
  lang = 'pl',
  className,
}: PlayerDockProps): ReactNode => {
  const t = DICTIONARY[lang];
  const hintId = useId();
  return (
    <div className={[styles.dock, win && styles.win, className].filter(Boolean).join(' ')}>
      {/* The visible text is the name (WCAG 2.5.3); the action is its description */}
      <span id={hintId} hidden>
        {t.dockTimeline}
      </span>
      <button
        type="button"
        className={styles.me}
        aria-describedby={hintId}
        onClick={(event) => {
          // Safari does not focus a tapped button, so the closed sheet would give the focus back to the page, not here
          event.currentTarget.focus();
          onShowTimeline();
        }}
      >
        <Avatar
          avatar={player.avatar}
          name={player.name}
          color={player.color}
          size={40}
          ring={win ? 'steal' : undefined}
          ringGap="var(--surface)"
        />
        <span className={styles.text}>
          <span className={styles.top}>
            <b className={styles.you}>{t.dockYou}</b>
            <Tokens count={player.tokens} size="sm" lang={lang} />
          </span>
          <span className={styles.line}>{t.dockLine(player.tokens, player.timeline.length)}</span>
        </span>
        <span className={styles.chevron}>
          <Icon name="chevron-up" size={18} strokeWidth={2.2} />
        </span>
      </button>
      <Button
        size="md"
        icon="arrow-right-left"
        aria-label={t.rowTradeTitle}
        data-testid="trade"
        disabled={tradeDisabled || player.tokens < TRADE_COST}
        onClick={onTrade}
        className={styles.trade}
      >
        <span className={styles.tradeLabel}>{t.dockTrade}</span>
      </Button>
    </div>
  );
};
