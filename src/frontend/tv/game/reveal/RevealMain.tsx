import type { ReactNode } from 'react';

import type { PlayerWithSpends, PublicPlayer, RevealResult, TableView, TvPlayer } from '../../../../shared/game';
import { useReducedMotion } from '../../../ui/useReducedMotion';
import { useTvText } from '../../tvLang';
import { PlayerBoard } from '../PlayerBoard';
import { PlayerList, type FailedSteal, type RowActionProps } from '../PlayerList';
import { PlayerTab } from '../PlayerTab';
import { isThiefHidden, timelineRowsOf } from '../timelineRows';
import turnStyles from '../turn/TurnMain.module.css';
import { useScreenSize } from '../useScreenSize';
import { AnswerRow } from './AnswerRow';
import { revealLayoutOf } from './revealLayout';
import styles from './RevealMain.module.css';
import { RevealSong } from './RevealSong';
import { RevealTimeline } from './RevealTimeline';

type Gained = { id: string; tone: 'hit' | 'steal' };

const gainedOf = (stolenBy: string | null, isRight: boolean, activeId: string): Gained | undefined => {
  if (stolenBy) {
    return { id: stolenBy, tone: 'steal' };
  }

  return isRight ? { id: activeId, tone: 'hit' } : undefined;
};

export const RevealMain = ({
  active,
  players,
  table,
  nextId,
  result,
  spotifyId,
  onJudge,
  isJudging,
  rowActions,
  onPodiumEntered,
  onKnownAnswerShown,
}: {
  active: PublicPlayer;
  players: TvPlayer[];
  table: TableView;
  nextId: string | undefined;
  result: RevealResult;
  spotifyId: string | null;
  onJudge: (accepted: boolean) => void;
  isJudging: boolean;
  rowActions?: (player: PlayerWithSpends) => RowActionProps;
  onPodiumEntered?: () => void;
  onKnownAnswerShown?: () => void;
}): ReactNode => {
  const { reveal } = result;
  const { card, cover, outcome, timedOutThief } = reveal;
  const t = useTvText();
  const layout = revealLayoutOf(active, players, result);
  const { places, focusPlace, missedPlace, thief } = layout;
  const rows = timelineRowsOf({
    places: places.length,
    screen: useScreenSize(),
    focusPlace,
    thiefPlace: thief?.before,
    keepsFocusRow: true,
    missedPlace,
  });

  const still = useReducedMotion();
  const isTokenFlying = reveal.answer?.tokenGranted && onKnownAnswerShown !== undefined && !still;
  const playersBeforeLanding = isTokenFlying
    ? players.map((player) =>
        player.id === active.id ? { ...player, tokens: Math.max(0, player.tokens - 1) } : player,
      )
    : players;

  const failedStealOf = (): FailedSteal | undefined => {
    if (timedOutThief) {
      return { id: timedOutThief, label: t.outcome.timeout };
    }

    return thief && isThiefHidden(rows) ? { id: thief.player.id, label: t.missedMark } : undefined;
  };

  return (
    <main className={turnStyles.main} data-testid="reveal" data-outcome={outcome}>
      <section className={`${turnStyles.left} ${styles.board}`} data-host-turn={!active.phone}>
        <PlayerBoard
          tab={<PlayerTab player={active} line={{ kind: 'outcome', outcome }} />}
          song={<RevealSong card={card} cover={cover} spotifyId={spotifyId} />}
        >
          <RevealTimeline active={active} layout={layout} rows={rows} />
          <div className={styles.results}>
            <AnswerRow
              answer={reveal.answer}
              onJudge={onJudge}
              isJudging={isJudging}
              hostPlays={!active.phone}
              playerId={active.id}
              onKnownAnswerShown={onKnownAnswerShown}
            />
          </div>
        </PlayerBoard>
      </section>

      <PlayerList
        active={active}
        players={playersBeforeLanding}
        table={table}
        nextId={nextId}
        rowActions={rowActions}
        gained={gainedOf(reveal.stolenBy, outcome === 'right', active.id)}
        failedSteal={failedStealOf()}
        onPodiumEntered={onPodiumEntered}
      />
    </main>
  );
};
