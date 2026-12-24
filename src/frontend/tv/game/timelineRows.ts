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
 * and the visible rows move just enough to show it, unless `keepsFocusRow`.
 */
export const timelineRowsOf = ({
  places,
  screen,
  focusPlace,
  thiefPlace = null,
  keepsFocusRow = false,
}: {
  places: number;
  screen: ScreenSize;
  focusPlace: number | null;
  thiefPlace?: number | null;
  keepsFocusRow?: boolean;
}): TimelineRows => {
  const perRow = perRowOf(screen);
  const rowCount = Math.ceil(places / perRow);
  const topRow =
    focusPlace === null ? 0 : Math.min(Math.floor(focusPlace / perRow), Math.max(0, rowCount - VISIBLE_ROWS));

  if (thiefPlace === null) {
    return { perRow, rowCount, topRow, thiefRow: null };
  }

  const thiefRow = Math.floor(Math.min(thiefPlace, places - 1) / perRow);
  const topRowWithThief = Math.min(thiefRow, Math.max(topRow, thiefRow - VISIBLE_ROWS + 1));

  return { perRow, rowCount, topRow: keepsFocusRow ? topRow : topRowWithThief, thiefRow };
};
