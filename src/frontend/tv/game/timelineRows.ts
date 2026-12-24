export type ScreenSize = { width: number; height: number };

/**
 * The places of the TV Timeline in rows, of which `VISIBLE_ROWS` show from `topRow` (0 = the first row). `thiefRow` is
 * the row of the Thief's place, null while there is none.
 */
export type TimelineRows = { perRow: number; rowCount: number; topRow: number; thiefRow: number | null };

export const VISIBLE_ROWS = 2;

const FEWEST_PER_ROW = 5;

const DESIGN_SCREEN_HEIGHT = 810;
const CARD_WIDTH_AT_DESIGN_HEIGHT = 140;
const CARD_SPACE_AT_DESIGN_HEIGHT = 12;
const PLAYER_LIST_AND_PADDING_AT_DESIGN_HEIGHT = 576;

const perRowOf = ({ width, height }: ScreenSize): number => {
  const widthAtDesignHeight = (width * DESIGN_SCREEN_HEIGHT) / height;
  const timelineWidth = widthAtDesignHeight - PLAYER_LIST_AND_PADDING_AT_DESIGN_HEIGHT;

  return Math.max(
    FEWEST_PER_ROW,
    Math.floor(
      (timelineWidth + CARD_SPACE_AT_DESIGN_HEIGHT) / (CARD_WIDTH_AT_DESIGN_HEIGHT + CARD_SPACE_AT_DESIGN_HEIGHT),
    ),
  );
};

/**
 * `places` counts the Cards and the "?" card. `focusPlace` is the index of the "?" card among them (null while there is
 * none): its row becomes the upper visible row, and the last row never leaves a row empty. `thiefPlace` is the index of
 * the place after the Thief's place (`places` after the last one, null while there is none). It takes no place in a row,
 * and the visible rows move just enough to show it. With `keepsFocusRow` the row of `focusPlace` always shows, and the
 * other visible row is the one above it only when `missedPlace` (or else the Thief's place) is there.
 */
export const timelineRowsOf = ({
  places,
  screen,
  focusPlace,
  thiefPlace = null,
  keepsFocusRow = false,
  missedPlace = null,
}: {
  places: number;
  screen: ScreenSize;
  focusPlace: number | null;
  thiefPlace?: number | null;
  keepsFocusRow?: boolean;
  missedPlace?: number | null;
}): TimelineRows => {
  const perRow = perRowOf(screen);
  const rowCount = Math.ceil(places / perRow);
  const topRow =
    focusPlace === null ? 0 : Math.min(Math.floor(focusPlace / perRow), Math.max(0, rowCount - VISIBLE_ROWS));

  if (thiefPlace === null) {
    return { perRow, rowCount, topRow, thiefRow: null };
  }

  const rowOf = (place: number): number => Math.floor(Math.min(place, places - 1) / perRow);
  const thiefRow = rowOf(thiefPlace);

  if (keepsFocusRow) {
    const isMarkAbove = focusPlace !== null && rowOf(missedPlace ?? thiefPlace) === rowOf(focusPlace) - 1;

    return { perRow, rowCount, topRow: isMarkAbove ? rowOf(focusPlace) - 1 : topRow, thiefRow };
  }

  const topRowWithThief = Math.min(thiefRow, Math.max(topRow, thiefRow - VISIBLE_ROWS + 1));

  return { perRow, rowCount, topRow: topRowWithThief, thiefRow };
};

/** False while there is no Thief's place. */
export const isThiefHidden = ({ topRow, thiefRow }: TimelineRows): boolean =>
  thiefRow !== null && (thiefRow < topRow || thiefRow >= topRow + VISIBLE_ROWS);
