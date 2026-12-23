import type { ReactNode } from 'react';

import type {
  PlayerWithSpends,
  PublicCard,
  PublicPlayer,
  RevealView,
  TableView,
  TvPlayer,
} from '../../../../shared/game';
import { PlayerBoard } from '../PlayerBoard';
import { PlayerList, type RowActionProps } from '../PlayerList';
import { PlayerTab } from '../PlayerTab';
import turnStyles from '../turn/TurnMain.module.css';
import { AnswerRow } from './AnswerRow';
import styles from './RevealMain.module.css';
import { RevealSong } from './RevealSong';
import { RevealTimeline, type CardRole } from './RevealTimeline';
import { StealResult } from './StealResult';

const shownCards = (
  active: PublicPlayer,
  thief: PublicPlayer | undefined,
  { card, outcome }: RevealView,
  position: number,
): { card: PublicCard; role?: CardRole }[] => {
  const plain = (cards: PublicCard[]) => cards.map((other) => ({ card: other }));

  if (thief) {
    const isNew = (other: PublicCard) => other.title === card.title && other.year === card.year;

    return thief.timeline.map((other) => ({ card: other, role: isNew(other) ? ('flying' as const) : undefined }));
  }

  switch (outcome) {
    case 'right':
      return active.timeline.map((other, i) => ({
        card: other,
        role: i === position ? ('landed' as const) : undefined,
      }));
    case 'timeout':
    case 'ended':
      return plain(active.timeline);
    case 'wrong':
      return [
        ...plain(active.timeline.slice(0, position)),
        { card, role: 'falling' },
        ...plain(active.timeline.slice(position)),
      ];
  }
};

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
  position,
  reveal,
  spotifyId,
  onJudge,
  judging,
  rowActions,
  onPodiumEntered,
}: {
  active: PublicPlayer;
  players: TvPlayer[];
  table: TableView;
  nextId: string | undefined;
  position: number;
  reveal: RevealView;
  spotifyId: string | null;
  onJudge: (accepted: boolean) => void;
  judging: boolean;
  rowActions?: (player: PlayerWithSpends) => RowActionProps;
  onPodiumEntered?: () => void;
}): ReactNode => {
  const { card, cover, outcome } = reveal;
  const thief = players.find(({ id }) => id === reveal.stolenBy);

  return (
    <main className={turnStyles.main} data-testid="reveal" data-outcome={outcome}>
      <section className={turnStyles.left}>
        <PlayerBoard
          tab={<PlayerTab player={active} line={{ kind: 'outcome', outcome }} />}
          song={<RevealSong card={card} cover={cover} spotifyId={spotifyId} />}
          timelineClassName={thief && styles.stolenBox}
        >
          <RevealTimeline cards={shownCards(active, thief, reveal, position)} playerName={active.name} />
          <div className={styles.results}>
            <AnswerRow answer={reveal.answer} onJudge={onJudge} judging={judging} hostPlays={!active.phone} />
            <StealResult reveal={reveal} players={players} />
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
        onPodiumEntered={onPodiumEntered}
      />
    </main>
  );
};
