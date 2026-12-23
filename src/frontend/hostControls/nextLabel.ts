import type { PublicPlayer, TableView, TvView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';

/** What the label of the host's "Następny" needs: also the phone view of the Phone host has it. */
export type NextInput = { table: TableView; players: PublicPlayer[]; next: TvView['next'] };

/** The label of the Next button: what Next does, as the server says (`view.next`). */
export const nextLabelOf = (t: Dictionary, { table, players, next }: NextInput): string => {
  if (!table.turn.reveal) {
    return t.nextAfterReveal;
  }

  if (next?.kind === 'end') {
    return t.showResults;
  }

  const nextPlayer = next?.kind === 'turn' && players.find(({ id }) => id === next.playerId);

  return nextPlayer ? t.nextPlayer(nextPlayer.name) : t.nextAfterReveal;
};
