import type { ReactNode } from 'react';

import type { PlayerWithSpends, PublicPlayer, RevealResult, TableView, TvPlayer } from '../../../../shared/game';
import { PlayerBoard } from '../PlayerBoard';
import { PlayerList, type RowActionProps } from '../PlayerList';
import { PlayerTab } from '../PlayerTab';
import turnStyles from '../turn/TurnMain.module.css';
import { AnswerRow } from './AnswerRow';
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
  const { card, cover, outcome } = reveal;

  return (
    <main className={turnStyles.main} data-testid="reveal" data-outcome={outcome}>
      <section className={turnStyles.left} data-host-turn={!active.phone}>
        <PlayerBoard
          tab={<PlayerTab player={active} line={{ kind: 'outcome', outcome }} />}
          song={<RevealSong card={card} cover={cover} spotifyId={spotifyId} />}
        >
          <RevealTimeline active={active} players={players} result={result} />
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
        players={players}
        table={table}
        nextId={nextId}
        rowActions={rowActions}
        gained={gainedOf(reveal.stolenBy, outcome === 'right', active.id)}
        timedOutThief={reveal.timedOutThief}
        onPodiumEntered={onPodiumEntered}
      />
    </main>
  );
};
