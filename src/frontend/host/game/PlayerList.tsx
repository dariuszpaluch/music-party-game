import type { ReactNode } from 'react';

import type { PublicPlayer, TableView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { gapBounds } from '../../shared/timeline';
import { nextPlayerOf, placesOf, turnOrderOf } from '../../shared/turnList';
import { PlayerRow, type PlayerRowProps } from '../../ui/PlayerRow';
import styles from './PlayerList.module.css';

const t = DICTIONARY.pl;

/** The host's buttons on the row of a player without a phone. */
export type RowActionProps = Pick<PlayerRowProps, 'stealAction' | 'onSteal' | 'onSwap' | 'busy'>;

/**
 * The players at the table in turn order: the turn number, the place in the ranking, who plays next, who steals, the
 * tokens and the card count. The active one is outlined in their colour and stays in view when the list scrolls.
 * @param props - Active player, everyone at the table and the table (turn order, target, steal window).
 * @returns the side panel.
 */
export const PlayerList = ({
  active,
  players,
  table,
  rowActions,
  gained,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  table: TableView;
  /** The host's steal and trade buttons for a player without a phone. */
  rowActions?: (player: PublicPlayer) => RowActionProps;
  /** The player who got a card in the reveal and how (hit or steal): their count ticks up with a "+1". */
  gained?: { id: string; tone: 'hit' | 'steal' };
}): ReactNode => {
  const { pending, turn } = table;
  const places = placesOf(players);
  const nextId = nextPlayerOf(table, players)?.id;
  const thief = turn.steal?.thief;
  const passed = turn.steal?.passed ?? [];
  /** The "kradnie <years>" tag of a player whose steal gap is confirmed, or the wait for the gap. */
  const stealTagOf = (id: string): string | undefined => {
    const pick = turn.steal?.picks.find(({ playerId }) => playerId === id);
    if (pick) return t.stealTag(t.gapRange(gapBounds(active.timeline, pick.gap)));
    return thief?.playerId === id && thief.picking ? t.stealTagPicking : undefined;
  };
  return (
    <aside className={styles.players} aria-labelledby="players-title">
      <div className={styles.head}>
        <h2 id="players-title" className={styles.title}>
          {t.playersTitle}
        </h2>
        <span className={styles.goal} data-testid="players-goal">
          {t.untilWin(table.target)}
        </span>
      </div>
      <ol className={styles.list}>
        {turnOrderOf(table.order, players).map((player, i) => (
          <li
            key={player.id}
            className={[
              styles.item,
              player.id === active.id && styles.active,
              passed.includes(player.id) && styles.passed,
            ]
              .filter(Boolean)
              .join(' ')}
            data-testid="tv-player"
            data-passed={passed.includes(player.id)}
            data-player-id={player.id}
            data-pending={pending.includes(player.id)}
            data-place={places.get(player.id)}
          >
            <PlayerRow
              player={player}
              place={places.get(player.id) ?? i + 1}
              turn={i + 1}
              active={player.id === active.id}
              next={player.id === nextId}
              steal={stealTagOf(player.id)}
              gained={player.id === gained?.id ? gained.tone : undefined}
              pending={pending.includes(player.id)}
              {...rowActions?.(player)}
            />
            {passed.includes(player.id) && <span className={styles.hint}>{t.stealPassed(player.name)}</span>}
          </li>
        ))}
      </ol>
    </aside>
  );
};
