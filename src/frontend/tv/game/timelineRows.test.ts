import { isThiefHidden, timelineRowsOf } from './timelineRows';

const FULL_HD = { width: 1920, height: 1080 };
const LAPTOP = { width: 1440, height: 810 };
const ULTRA_WIDE = { width: 2560, height: 1080 };
const SUPER_WIDE = { width: 3840, height: 1080 };

describe('timelineRowsOf', () => {
  it('puts 5 cards in a row on a 16:9 screen, 8 on 21:9 and 15 on 32:9', () => {
    expect(timelineRowsOf({ places: 1, screen: LAPTOP, focusPlace: null })).toEqual({
      perRow: 5,
      rowCount: 1,
      topRow: 0,
      thiefRow: null,
    });
    expect(timelineRowsOf({ places: 5, screen: FULL_HD, focusPlace: 3 })).toEqual({
      perRow: 5,
      rowCount: 1,
      topRow: 0,
      thiefRow: null,
    });
    expect(timelineRowsOf({ places: 10, screen: LAPTOP, focusPlace: null })).toEqual({
      perRow: 5,
      rowCount: 2,
      topRow: 0,
      thiefRow: null,
    });
    expect(timelineRowsOf({ places: 16, screen: ULTRA_WIDE, focusPlace: null })).toEqual({
      perRow: 8,
      rowCount: 2,
      topRow: 0,
      thiefRow: null,
    });
    expect(timelineRowsOf({ places: 20, screen: SUPER_WIDE, focusPlace: 19 })).toEqual({
      perRow: 15,
      rowCount: 2,
      topRow: 0,
      thiefRow: null,
    });
  });

  it('never puts fewer than 5 cards in a row, also on a 16:10 and a 4:3 screen', () => {
    const perRowAt = (width: number, height: number) =>
      timelineRowsOf({ places: 9, screen: { width, height }, focusPlace: null }).perRow;

    expect([perRowAt(1280, 800), perRowAt(1024, 768)]).toEqual([5, 5]);
  });

  it('shows the start of the timeline while there is no "?" card', () => {
    expect(timelineRowsOf({ places: 19, screen: FULL_HD, focusPlace: null })).toMatchObject({
      rowCount: 4,
      topRow: 0,
    });
  });

  it('scrolls so that the row of the "?" card is the upper of the two rows on screen', () => {
    const topRowAt = (focusPlace: number) => timelineRowsOf({ places: 20, screen: FULL_HD, focusPlace }).topRow;

    expect([0, 4, 5, 9, 10, 14].map(topRowAt)).toEqual([0, 0, 1, 1, 2, 2]);
  });

  describe('with the place of a thief, which is no place of a row', () => {
    const rowsAt = (focusPlace: number, thiefPlace: number, places = 20) => {
      const { rowCount, topRow, thiefRow } = timelineRowsOf({ places, screen: LAPTOP, focusPlace, thiefPlace });

      return { rowCount, topRow, thiefRow };
    };

    it('stands beside the place after it, or after the last place, and adds no row', () => {
      expect(rowsAt(0, 4, 10)).toEqual({ rowCount: 2, topRow: 0, thiefRow: 0 });
      expect(rowsAt(0, 5, 10)).toEqual({ rowCount: 2, topRow: 0, thiefRow: 1 });
      expect(rowsAt(0, 10, 10)).toEqual({ rowCount: 2, topRow: 0, thiefRow: 1 });
    });

    it('does not scroll while its row is on screen', () => {
      expect([5, 9, 10, 14].map((thiefPlace) => rowsAt(7, thiefPlace).topRow)).toEqual([1, 1, 1, 1]);
    });

    it('scrolls just enough to show its row', () => {
      expect([0, 15, 20].map((thiefPlace) => rowsAt(7, thiefPlace).topRow)).toEqual([0, 2, 2]);
      expect(rowsAt(0, 19).topRow).toBe(2);
      expect(rowsAt(19, 0).topRow).toBe(0);
    });

    describe('in the Reveal, where the row of the new card always shows', () => {
      const revealAt = (focusPlace: number, thiefPlace: number, missedPlace: number | null = null) => {
        const rows = timelineRowsOf({
          places: 20,
          screen: LAPTOP,
          focusPlace,
          thiefPlace,
          missedPlace,
          keepsFocusRow: true,
        });

        return { topRow: rows.topRow, isHidden: isThiefHidden(rows) };
      };

      it('shows the row above it only when the failed Steal is there', () => {
        expect(revealAt(7, 0)).toEqual({ topRow: 0, isHidden: false });
        expect(revealAt(7, 7)).toEqual({ topRow: 1, isHidden: false });
        expect(revealAt(7, 12)).toEqual({ topRow: 1, isHidden: false });
      });

      it('hides a failed Steal that is farther away', () => {
        expect(revealAt(7, 19)).toEqual({ topRow: 1, isHidden: true });
        expect(revealAt(12, 0)).toEqual({ topRow: 2, isHidden: true });
      });

      it('shows the wrong Position of the Active player above a won Steal', () => {
        expect(revealAt(12, 12, 6)).toEqual({ topRow: 1, isHidden: false });
        expect(revealAt(12, 12, 19)).toEqual({ topRow: 2, isHidden: false });
      });
    });
  });

  it('shows the last two rows when the "?" card is in the last row', () => {
    expect(timelineRowsOf({ places: 20, screen: FULL_HD, focusPlace: 17 })).toMatchObject({ rowCount: 4, topRow: 2 });
    expect(timelineRowsOf({ places: 11, screen: LAPTOP, focusPlace: 10 })).toMatchObject({ rowCount: 3, topRow: 1 });
  });
});
