import { lobbySizes } from './lobbySizes';

describe('lobbySizes', () => {
  it.each([
    [0, 136, 4],
    [3, 136, 4],
    [4, 96, 4],
    [7, 96, 4],
    [8, 80, 5],
    [9, 80, 5],
    [10, 60, 5],
    [14, 60, 5],
    [15, 48, 6],
    [40, 48, 6],
  ])('on a tall screen %i players get an avatar of %i px, %i cards per row', (players, avatar, columns) => {
    expect(lobbySizes(players, 'tall')).toMatchObject({ avatar, columns });
  });

  it.each([3, 7, 9, 14, 15])('on a short screen %i players get a smaller avatar, as many cards per row', (players) => {
    const tall = lobbySizes(players, 'tall');
    const short = lobbySizes(players, 'short');
    expect(short.avatar).toBeLessThan(tall.avatar);
    expect(short.columns).toBe(tall.columns);
  });

  it.each([
    [3, 4],
    [7, 8],
    [9, 10],
    [14, 15],
  ])('on a short screen the avatar gets smaller from %i to %i players', (before, after) => {
    expect(lobbySizes(after, 'short').avatar).toBeLessThan(lobbySizes(before, 'short').avatar);
  });

  it.each(['tall', 'short'] as const)('on a %s screen the device is a bare icon from 15 players', (screen) => {
    expect([14, 15].map((players) => lobbySizes(players, screen).device)).toEqual(['chip', 'icon']);
  });
});
