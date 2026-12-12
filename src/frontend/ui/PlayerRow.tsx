import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../shared/game';
import { DICTIONARY, type Lang } from '../shared/i18n';
import { medalOf } from '../shared/medal';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Chip } from './Chip';
import styles from './PlayerRow.module.css';
import { Tokens } from './Tokens';

/** The host's steal button for a player without a phone: `can` steal, `on` steals now, `off` greyed (someone else steals). */
export type RowStealAction = 'can' | 'on' | 'off';

export type PlayerRowProps = Omit<ComponentProps<'div'>, 'children'> & {
  player: PublicPlayer;
  /** The real ranking place (1, 1, 3 when two share 1st); 1st to 3rd get the medal colour. */
  place: number;
  /** The place in the turn order, shown first when given. */
  turn?: number;
  /** `tv` (default) or the smaller `phone` row. */
  size?: 'tv' | 'phone';
  /** Plays now: the row in the player's colour. */
  active?: boolean;
  /** Plays next: the "następny" tag. */
  next?: boolean;
  /** The text of the lime steal tag, e.g. "kradnie 1983–1992". */
  steal?: ReactNode;
  stealClassName?: string;
  /** Just got a card: the count ticks up with a "+1". `steal` is lime (lime only for steals), `hit` is teal. */
  gained?: 'hit' | 'steal';
  /** Joined late: plays from the next round. */
  pending?: boolean;
  /** Tokens being paid now (see `Tokens`). */
  spend?: number;
  spendClassName?: string;
  stealAction?: RowStealAction;
  onSteal?: () => void;
  /** Shows the host's "3 → karta" trade button. */
  onSwap?: () => void;
  /** Disables the host's buttons while a request runs. */
  busy?: boolean;
  /** Language of the texts (the TV is Polish). */
  lang?: Lang;
};

/**
 * One row of the players list (canvas `UI-PlayerRow`, `DS-PlayerRows`): turn number, avatar, name with the ranking
 * place, the next and steal tags, tokens, the host's buttons and the card count. Native div props pass through.
 * Test ids of the parts: `tv-place`, `tv-next`, `tv-steal-tag`, `tv-pending`, `tv-card-count`, `tv-card-gain`,
 * `row-steal`, `row-trade`.
 * @param props - The player, place, look and the host's actions.
 * @returns the row.
 */
export const PlayerRow = ({
  player,
  place,
  turn,
  size = 'tv',
  active = false,
  next = false,
  steal,
  stealClassName,
  gained,
  pending = false,
  spend,
  spendClassName,
  stealAction,
  onSteal,
  onSwap,
  busy = false,
  lang = 'pl',
  className,
  style,
  ...rest
}: PlayerRowProps): ReactNode => {
  const t = DICTIONARY[lang];
  const tv = size === 'tv';
  const cards = player.timeline.length;
  const medal = medalOf(place);
  const look = active ? styles.active : gained ? styles.gained : steal ? styles.stealing : undefined;
  return (
    <div
      {...rest}
      className={[
        styles.row,
        styles[size],
        look,
        gained && (gained === 'steal' ? styles.gainSteal : styles.gainHit),
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ ...style, '--player': player.color } as CSSProperties}
    >
      {turn !== undefined && <span className={styles.turn}>{turn}</span>}
      <Avatar
        avatar={player.avatar}
        name={player.name}
        color={player.color}
        size={tv ? 56 : 40}
        ring={active ? 'player' : gained === 'steal' ? 'steal' : gained === 'hit' ? 'teal' : undefined}
        ringGap="var(--raised)"
      />
      <div className={styles.info}>
        <span className={styles.nameLine}>
          <span className={styles.name}>{player.name}</span>
          <span
            className={medal ? `${styles.place} ${styles[medal]}` : styles.place}
            title={t.placeLabel}
            data-testid="tv-place"
          >
            #{place}
          </span>
          {next && (
            <span className={styles.next} data-testid="tv-next">
              {t.nextBadge}
            </span>
          )}
          {steal && (
            <Chip tone="steal" solid size="sm" icon="arrow-down" className={stealClassName} data-testid="tv-steal-tag">
              {steal}
            </Chip>
          )}
        </span>
        {pending && (
          <span className={styles.pending} data-testid="tv-pending">
            {t.playerFromNextRound}
          </span>
        )}
        <Tokens
          count={player.tokens}
          size={tv ? 'md' : 'sm'}
          spend={spend}
          spendClassName={spendClassName}
          lang={lang}
        />
      </div>
      {stealAction && (
        <Button
          variant="steal"
          size="sm"
          pressed={stealAction === 'on' || undefined}
          iconRight={stealAction === 'on' ? 'check' : undefined}
          disabled={stealAction === 'off' || busy}
          data-testid="row-steal"
          onClick={onSteal}
        >
          {stealAction === 'on' ? t.rowStealOn : t.rowSteal}
        </Button>
      )}
      {onSwap && (
        <Button
          variant="gold"
          size="sm"
          title={t.rowTradeTitle}
          disabled={busy}
          data-testid="row-trade"
          onClick={onSwap}
        >
          {t.rowTrade}
        </Button>
      )}
      <span className={styles.count}>
        {gained && (
          <span className={styles.plus} aria-hidden="true" data-testid="tv-card-gain">
            +1
          </span>
        )}
        <span className={styles.window}>
          <span className={gained ? styles.tick : undefined}>
            {gained && (
              <span className={styles.old} aria-hidden="true">
                {cards - 1}
              </span>
            )}
            <span className={gained ? styles.flash : undefined} data-testid="tv-card-count">
              {cards}
            </span>
          </span>
        </span>
        <span className={styles.unit}>{t.cardsUnit(cards)}</span>
      </span>
    </div>
  );
};
