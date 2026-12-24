import type { ReactNode } from 'react';

import type { PlayerWithSpends, PublicPlayer, TableView, TvPlayer } from '../../../shared/game';
import { positionBounds } from '../../shared/timeline';
import { placesOf, turnOrderOf } from '../../shared/turnList';
import { PlayerRow, type PlayerRowProps } from '../../ui/PlayerRow';
import { useTvText } from '../tvLang';
import styles from './PlayerList.module.css';
import { podiumOf } from './podium';
import { PodiumSection } from './PodiumSection';

export type RowActionProps = Pick<PlayerRowProps, 'stealAction' | 'onSteal' | 'onSwap' | 'busy'>;

/** A failed Steal that the Timeline does not show, and why it failed. */
export type FailedSteal = { id: string; label: string };

export const PlayerList = ({
  active,
  players,
  table,
  nextId,
  rowActions,
  gained,
  failedSteal,
  onPodiumEntered,
}: {
  active: PublicPlayer;
  players: TvPlayer[];
  table: TableView;
  /** The player of the Turn that Next starts. */
  nextId: string | undefined;
  rowActions?: (player: PlayerWithSpends) => RowActionProps;
  gained?: { id: string; tone: 'hit' | 'steal' };
  failedSteal?: FailedSteal;
  /** Set while the podium was not shown yet: it then opens with a slide and calls this when the slide ends. */
  onPodiumEntered?: () => void;
}): ReactNode => {
  const t = useTvText();
  const { turnSkip, turn } = table;
  const places = placesOf(players);
  const podium = podiumOf(players);
  const thief = turn.steal?.thief;
  const passed = turn.steal?.passed ?? [];

  const stealTagOf = (id: string): string | undefined => {
    const confirmed = turn.steal?.confirmedSelections.find(({ playerId }) => playerId === id);

    if (confirmed) {
      return t.stealTag(t.positionRange(positionBounds(active.timeline, confirmed.position)));
    }

    return thief?.playerId === id && thief.selecting ? t.stealTagSelecting : undefined;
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
      {podium && <PodiumSection podium={podium} onEntered={onPodiumEntered} />}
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
            data-turn-skip={turnSkip.includes(player.id)}
            data-place={places.get(player.id)}
          >
            <PlayerRow
              lang={t.lang}
              player={player}
              place={places.get(player.id) ?? i + 1}
              turn={i + 1}
              active={player.id === active.id}
              next={player.id === nextId}
              steal={stealTagOf(player.id)}
              gained={player.id === gained?.id ? gained.tone : undefined}
              failedSteal={player.id === failedSteal?.id ? failedSteal.label : undefined}
              turnSkip={turnSkip.includes(player.id)}
              away={player.away}
              {...rowActions?.(player)}
            />
            {passed.includes(player.id) && <span className={styles.hint}>{t.stealPassed(player.name)}</span>}
          </li>
        ))}
      </ol>
    </aside>
  );
};
