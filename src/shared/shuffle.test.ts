import { shuffle } from './shuffle';

it('shuffle does not change its input', () => {
  const input = [1, 2, 3, 4];
  expect(shuffle(input, () => 0)).toHaveLength(4);
  expect(input).toEqual([1, 2, 3, 4]);
});
