// Helpers of the TV end screen (canvas `Host-End`): the ranking as rows, the winner's sign size and the equalizer bars.
import type { PublicPlayer, Standing } from '../../../shared/game';

/** One line of the ranking: a player and the real place (a shared place keeps its number). */
export type Row = { player: PublicPlayer; place: number };

/** Width in px that the winner's name sign may take (the card is 560 px wide with 22 px padding and a glow). */
const SIGN_WIDTH = 500;
const SIGN_MAX = 58;
const SIGN_MIN = 24;
/** Monoton letters are about 0.85 em wide on average and 1.15 em for the widest ("W"); the sign never wraps. */
const EM_PER_LETTER = 1;

/**
 * The ranking as rows for the screen.
 * @param players - Everyone at the table.
 * @param standings - The final ranking from the server, best first.
 * @returns the rows in ranking order; a ranked player who left the table is skipped.
 */
export const rowsOf = (players: readonly PublicPlayer[], standings: readonly Standing[]): Row[] =>
  standings.flatMap(({ playerId, place }): Row[] => {
    const player = players.find(({ id }) => id === playerId);
    return player ? [{ player, place }] : [];
  });

/**
 * Font size of the winner's name sign. The sign never wraps, so a long name gets a smaller size.
 * @param text - The text of the sign.
 * @returns the size in px, 24 to 58.
 */
export const nameSignSize = (text: string): number =>
  Math.max(SIGN_MIN, Math.min(SIGN_MAX, Math.floor(SIGN_WIDTH / (Array.from(text).length * EM_PER_LETTER))));

/**
 * Height of the equalizer bar of one card: newer songs are taller.
 * @param year - Year of the card.
 * @returns the height in percent of the bar area, 28 to 100.
 */
export const barHeightOf = (year: number): number => Math.round(28 + Math.max(0, Math.min(1, (year - 1960) / 60)) * 72);
