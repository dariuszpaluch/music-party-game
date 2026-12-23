import type { PublicPlayer, Standing } from '../../shared/game';

export type Row = { player: PublicPlayer; place: number };

export const rowsOf = (players: readonly PublicPlayer[], standings: readonly Standing[]): Row[] =>
  standings.flatMap(({ playerId, place }): Row[] => {
    const player = players.find(({ id }) => id === playerId);

    return player ? [{ player, place }] : [];
  });
