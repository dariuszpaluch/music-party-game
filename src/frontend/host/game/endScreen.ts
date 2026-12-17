import type { PublicPlayer, Standing } from '../../../shared/game';

export type Row = { player: PublicPlayer; place: number };

/** Width in px that the winner's name sign may take (the card is 560 px wide with 22 px padding and a glow). */
const SIGN_WIDTH = 500;
const SIGN_MAX = 58;
const SIGN_MIN = 24;
/** Monoton letters are about 0.85 em wide on average and 1.15 em for the widest ("W"); the sign never wraps. */
const EM_PER_LETTER = 1;

export const rowsOf = (players: readonly PublicPlayer[], standings: readonly Standing[]): Row[] =>
  standings.flatMap(({ playerId, place }): Row[] => {
    const player = players.find(({ id }) => id === playerId);

    return player ? [{ player, place }] : [];
  });

/** The sign never wraps, so a long name gets a smaller size. */
export const nameSignSize = (text: string): number =>
  Math.max(SIGN_MIN, Math.min(SIGN_MAX, Math.floor(SIGN_WIDTH / (Array.from(text).length * EM_PER_LETTER))));

/** Newer songs are taller. */
export const barHeightOf = (year: number): number => Math.round(28 + Math.max(0, Math.min(1, (year - 1960) / 60)) * 72);
