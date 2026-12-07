import { DICTIONARY } from './i18n';

describe('playersWaiting', () => {
  it.each([
    [0, '0 graczy'],
    [1, '1 gracz'],
    [2, '2 gracze'],
    [5, '5 graczy'],
    [12, '12 graczy'],
    [22, '22 gracze'],
  ])('uses the Polish plural for %i', (n, start) => {
    expect(DICTIONARY.pl.playersWaiting(n)).toBe(`${start} · czekamy na resztę`);
  });

  it('uses the English plural', () => {
    expect(DICTIONARY.en.playersWaiting(1)).toBe('1 player · waiting for the rest');
    expect(DICTIONARY.en.playersWaiting(3)).toBe('3 players · waiting for the rest');
  });
});
