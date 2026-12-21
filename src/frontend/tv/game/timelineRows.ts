export type ScreenSize = { width: number; height: number };

/**
 * How the TV Timeline lays out its places: `big` cards in one row, or `row` cards in rows of `perRow`, of which
 * `VISIBLE_ROWS` show from `topRow` (0 = the first row).
 */
export type TimelineRows = { cardSize: 'big' } | { cardSize: 'row'; perRow: number; rowCount: number; topRow: number };

export const VISIBLE_ROWS = 2;

const MOST_BIG_CARDS = 4;

// The board is drawn for a screen 810 px high; every length below is in those pixels and grows with the screen height.
const BOARD_HEIGHT = 810;
const ROW_CARD_WIDTH = 140;
const CARD_SPACE = 12;
// The player list, the spaces around the board and the padding of the Timeline box.
const BESIDE_TIMELINE = 576;

const perRowOf = ({ width, height }: ScreenSize): number => {
  const boardWidth = (width * BOARD_HEIGHT) / height;

  return Math.max(1, Math.floor((boardWidth - BESIDE_TIMELINE + CARD_SPACE) / (ROW_CARD_WIDTH + CARD_SPACE)));
};

/**
 * `places` counts the Cards, the "?" card and the steal cards. `focusPlace` is the index of the "?" card among them
 * (null while there is none): its row becomes the upper visible row, and the last row never leaves a row empty.
 */
export const timelineRowsOf = ({
  places,
  screen,
  focusPlace,
}: {
  places: number;
  screen: ScreenSize;
  focusPlace: number | null;
}): TimelineRows => {
  if (places <= MOST_BIG_CARDS) {
    return { cardSize: 'big' };
  }

  const perRow = perRowOf(screen);
  const rowCount = Math.ceil(places / perRow);
  const lastTopRow = Math.max(0, rowCount - VISIBLE_ROWS);
  const topRow = focusPlace === null ? 0 : Math.min(Math.floor(focusPlace / perRow), lastTopRow);

  return { cardSize: 'row', perRow, rowCount, topRow };
};
