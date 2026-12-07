import { decadeColor, gapBounds } from './timeline';

describe('timeline helpers', () => {
  it('gives each decade the colour of the design, and a sand colour to the others', () => {
    expect(decadeColor(1969)).toBe('#B992FF');
    expect(decadeColor(1977)).toBe('#FFA43A');
    expect(decadeColor(1988)).toBe('#FF6B9E');
    expect(decadeColor(1990)).toBe('#3DDBB0');
    expect(decadeColor(2005)).toBe('#FFE15A');
    expect(decadeColor(2018)).toBe('#4FC3F7');
    expect(decadeColor(2024)).toBe('#B8F15A');
    expect(decadeColor(1958)).toBe('#E8C9A0');
  });

  it('names the years around a gap', () => {
    const timeline = [1977, 1992].map((year) => ({ title: 't', artist: 'a', year }));
    expect(gapBounds(timeline, 0)).toEqual({ before: null, after: 1977 });
    expect(gapBounds(timeline, 1)).toEqual({ before: 1977, after: 1992 });
    expect(gapBounds(timeline, 2)).toEqual({ before: 1992, after: null });
  });
});
