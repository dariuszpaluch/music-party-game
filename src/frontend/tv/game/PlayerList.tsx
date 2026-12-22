import type { AnimationEvent, ReactNode } from 'react';

import type { PlayerWithSpends, PublicPlayer, TableView, TvPlayer } from '../../../shared/game';
import { medalOf } from '../../shared/medal';
import { positionBounds } from '../../shared/timeline';
import { placesOf, turnOrderOf } from '../../shared/turnList';
import { Avatar } from '../../ui/Avatar';
import { PlayerRow, type PlayerRowProps } from '../../ui/PlayerRow';
import { useTvText } from '../tvLang';
import styles from './PlayerList.module.css';
import { podiumOf, type Podium } from './podium';

const LEADER_AVATAR_PX = 36;
const AVATAR_PX = 30;

const PodiumSection = ({
  podium: { steps, leaders },
  onEntered,
}: {
  podium: Podium<PublicPlayer>;
  onEntered?: () => void;
}): ReactNode => {
  const t = useTvText();
  const isTied = leaders.length > 1;
  const cards = leaders[0].timeline.length;

  const endEntrance = (event: AnimationEvent): void => {
    if (event.target === event.currentTarget) {
      onEntered?.();
    }
  };

  return (
    <section
      className={onEntered ? `${styles.podium} ${styles.entering}` : styles.podium}
      aria-label={t.podiumLabel}
      data-testid="tv-podium"
      onAnimationEnd={endEntrance}
    >
      <div className={styles.podiumClip}>
        <div className={styles.podiumBody}>
          <ol className={styles.steps}>
            {steps.map(({ player, place }) => (
              <li
                key={player.id}
                className={`${styles.step} ${styles[medalOf(place) ?? 'bronze']}`}
                aria-label={t.podiumStep(place, player.name, player.timeline.length)}
              >
                <Avatar
                  avatar={player.avatar}
                  name={player.name}
                  color={player.color}
                  size={place === 1 ? LEADER_AVATAR_PX : AVATAR_PX}
                  ring={place === 1 ? 'yellow' : undefined}
                  ringGap="var(--surface)"
                />
                <span className={styles.block} aria-hidden="true">
                  {place}
                </span>
              </li>
            ))}
          </ol>
          <div className={styles.lead}>
            <span className={styles.leadLabel}>{isTied ? t.podiumLeaders : t.podiumLeader}</span>
            <span className={styles.leader} data-testid="podium-leader">
              {new Intl.ListFormat(t.lang, { type: 'conjunction' }).format(leaders.map(({ name }) => name))}
            </span>
            <span className={styles.leadCards}>{isTied ? t.podiumCardsEach(cards) : t.endCards(cards)}</span>
          </div>
        </div>
      </div>
    </section>
  );
};

export type RowActionProps = Pick<PlayerRowProps, 'stealAction' | 'onSteal' | 'onSwap' | 'busy'>;

export const PlayerList = ({
  active,
  players,
  table,
  nextId,
  rowActions,
  gained,
  onPodiumEntered,
}: {
  active: PublicPlayer;
  players: TvPlayer[];
  table: TableView;
  /** The player of the Turn that Next starts. */
  nextId: string | undefined;
  rowActions?: (player: PlayerWithSpends) => RowActionProps;
  gained?: { id: string; tone: 'hit' | 'steal' };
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
