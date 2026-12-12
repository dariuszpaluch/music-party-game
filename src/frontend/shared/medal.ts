// The one medal rule of the TV and the phone: the ranking place, the end-screen records.

const MEDALS = ['gold', 'silver', 'bronze'] as const;

/** The medal of the first three places. */
export type Medal = (typeof MEDALS)[number];

/**
 * The medal of a real ranking place. A shared place keeps its number, so places 1, 1, 3 give gold, gold, bronze.
 * @param place - The real place from the ranking (1 = best).
 * @returns the medal, or null below 3rd place.
 */
export const medalOf = (place: number): Medal | null => MEDALS[place - 1] ?? null;
