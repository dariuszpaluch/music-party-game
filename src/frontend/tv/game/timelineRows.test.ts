import { timelineRowsOf } from './timelineRows';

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
    });
    expect(timelineRowsOf({ places: 5, screen: FULL_HD, focusPlace: 3 })).toEqual({
      perRow: 5,
      rowCount: 1,
      topRow: 0,
    });
    expect(timelineRowsOf({ places: 10, screen: LAPTOP, focusPlace: null })).toEqual({
      perRow: 5,
      rowCount: 2,
      topRow: 0,
    });
    expect(timelineRowsOf({ places: 16, screen: ULTRA_WIDE, focusPlace: null })).toEqual({
      perRow: 8,
      rowCount: 2,
      topRow: 0,
    });
    expect(timelineRowsOf({ places: 20, screen: SUPER_WIDE, focusPlace: 19 })).toEqual({
      perRow: 15,
      rowCount: 2,
      topRow: 0,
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

  describe('with steal cards, which the Reveal does not show', () => {
    it('starts from the top row of the Reveal, so the Reveal does not scroll', () => {
      const cards = 9;
      const reveal = { places: cards + 1, focusPlace: 4 };
      const stealCardsBeforeQuestion = 1;
      const turn = timelineRowsOf({
        places: reveal.places + stealCardsBeforeQuestion,
        screen: LAPTOP,
        focusPlace: reveal.focusPlace + stealCardsBeforeQuestion,
        reveal,
      });

      expect(turn).toMatchObject({ rowCount: 3, topRow: 0 });
      expect(timelineRowsOf({ screen: LAPTOP, ...reveal }).topRow).toBe(turn.topRow);
    });

    it('still shows the "?" card when the steal cards push it two rows down', () => {
      const reveal = { places: 10, focusPlace: 7 };
      const stealCardsBeforeQuestion = 5;
      const turn = timelineRowsOf({
        places: reveal.places + stealCardsBeforeQuestion,
        screen: LAPTOP,
        focusPlace: reveal.focusPlace + stealCardsBeforeQuestion,
        reveal,
      });

      expect(turn).toMatchObject({ rowCount: 3, topRow: 1 });
    });
  });

  it('shows the last two rows when the "?" card is in the last row', () => {
    expect(timelineRowsOf({ places: 20, screen: FULL_HD, focusPlace: 17 })).toMatchObject({ rowCount: 4, topRow: 2 });
    expect(timelineRowsOf({ places: 11, screen: LAPTOP, focusPlace: 10 })).toMatchObject({ rowCount: 3, topRow: 1 });
  });
});
