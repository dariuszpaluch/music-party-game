const MEDALS = ['gold', 'silver', 'bronze'] as const;

export type Medal = (typeof MEDALS)[number];

/** A shared place keeps its number, so places 1, 1, 3 give gold, gold, bronze. */
export const medalOf = (place: number): Medal | null => MEDALS[place - 1] ?? null;
