export type ScreenSize = { width: number; height: number };

/**
 * How the TV Timeline lays out its places: `big` cards in one row, or `row` cards in rows of `perRow`, of which
 * `VISIBLE_ROWS` show from `topRow` (0 = the first row).
 */
export type TimelineRows = { cardSize: 'big' } | { cardSize: 'row'; perRow: number; rowCount: number; topRow: number };

export const VISIBLE_ROWS = 2;

const MOST_BIG_CARDS = 4;

const DESIGN_SCREEN_HEIGHT = 810;
const ROW_CARD_WIDTH_AT_DESIGN_HEIGHT = 140;
const CARD_SPACE_AT_DESIGN_HEIGHT = 12;
const PLAYER_LIST_AND_PADDING_AT_DESIGN_HEIGHT = 576;

const perRowOf = ({ width, height }: ScreenSize): number => {
  const widthAtDesignHeight = (width * DESIGN_SCREEN_HEIGHT) / height;
  const timelineWidth = widthAtDesignHeight - PLAYER_LIST_AND_PADDING_AT_DESIGN_HEIGHT;

  return Math.max(
    1,
    Math.floor(
      (timelineWidth + CARD_SPACE_AT_DESIGN_HEIGHT) / (ROW_CARD_WIDTH_AT_DESIGN_HEIGHT + CARD_SPACE_AT_DESIGN_HEIGHT),
    ),
  );
};

/** The Timeline that the Reveal of the Turn will show: the Cards with the new card at `focusPlace`, no steal cards. */
export type RevealPlaces = { places: number; focusPlace: number };

/**
 * `places` counts the Cards, the "?" card and the steal cards. `focusPlace` is the index of the "?" card among them
 * (null while there is none): its row becomes the upper visible row, and the last row never leaves a row empty.
 * With `reveal`, the Turn shows the top row that the Reveal will show, so the Reveal does not scroll; only when the
 * steal cards before the "?" card push it out of those two rows does the Turn scroll down to it.
 */
export const timelineRowsOf = ({
  places,
  screen,
  focusPlace,
  reveal,
}: {
  places: number;
  screen: ScreenSize;
  focusPlace: number | null;
  reveal?: RevealPlaces;
}): TimelineRows => {
  if (places <= MOST_BIG_CARDS) {
    return { cardSize: 'big' };
  }

  const perRow = perRowOf(screen);
  const rowCount = Math.ceil(places / perRow);
  const lastTopRow = Math.max(0, rowCount - VISIBLE_ROWS);

  if (focusPlace === null) {
    return { cardSize: 'row', perRow, rowCount, topRow: 0 };
  }

  const focusRow = Math.floor(focusPlace / perRow);
  const revealRows = reveal && timelineRowsOf({ ...reveal, screen });
  const topRow = revealRows
    ? Math.max(revealRows.cardSize === 'row' ? revealRows.topRow : 0, focusRow - VISIBLE_ROWS + 1)
    : Math.min(focusRow, lastTopRow);

  return { cardSize: 'row', perRow, rowCount, topRow };
};
