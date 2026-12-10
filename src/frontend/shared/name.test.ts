import { shapeName } from './name';

describe('shapeName', () => {
  it.each([
    ['', ''],
    ['  tomek', 'Tomek'],
    ['łukasz', 'Łukasz'],
    ['TOmek', 'TOmek'],
    ['Wmmmmmmmmmmm', 'Wmmmmmmmmm'],
  ])('turns %j into %j', (typed, name) => {
    expect(shapeName(typed)).toBe(name);
  });
});
