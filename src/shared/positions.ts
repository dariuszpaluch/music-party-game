/**
 * The Positions of a sorted Timeline: 0 is before the first Card, `timeline.length` is after the last one. The number
 * between two Cards of the same year is left out, because the Positions around them are right for that year too.
 */
export const positionsOf = (timeline: readonly { year: number }[]): number[] =>
  Array.from({ length: timeline.length + 1 }, (_, position) => position).filter(
    (position) => position === 0 || timeline[position - 1].year !== timeline[position]?.year,
  );
