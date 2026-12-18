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

describe('endCardUnit', () => {
  it.each([
    [0, 'kart'],
    [1, 'karta'],
    [2, 'karty'],
    [4, 'karty'],
    [5, 'kart'],
    [10, 'kart'],
    [12, 'kart'],
    [14, 'kart'],
    [22, 'karty'],
    [24, 'karty'],
    [25, 'kart'],
  ])('uses the Polish plural for %i', (n, unit) => {
    expect(DICTIONARY.pl.endCardUnit(n)).toBe(unit);
    expect(DICTIONARY.pl.endCards(n)).toBe(`${n} ${unit}`);
  });

  it('uses the English plural', () => {
    expect(DICTIONARY.en.endCardUnit(1)).toBe('card');
    expect(DICTIONARY.en.endCardUnit(2)).toBe('cards');
  });
});

describe('place texts', () => {
  it('keep the number and "miejsce" / "place" together, so a 320 px phone does not wrap after "1."', () => {
    expect(DICTIONARY.pl.endHero.winner.sub).toBe('Koniec gry · 1. miejsce');
    expect(DICTIONARY.pl.endPhonePlace(2)).toBe('2. miejsce');
    expect(DICTIONARY.en.endHero.winner.sub).toBe('Game over · 1st place');
    expect(DICTIONARY.en.endPhonePlace(3)).toBe('3rd place');
  });
});

describe('undoQuestion', () => {
  it('names the Verdict, Omit song, Repeat turn and Next moves', () => {
    expect(DICTIONARY.pl.undoQuestion('verdict', 'Kasia')).toBe('Cofnąć: ocenę odpowiedzi?');
    expect(DICTIONARY.pl.undoQuestion('omit-song', null)).toBe('Cofnąć: wyłączenie piosenki?');
    expect(DICTIONARY.pl.undoQuestion('repeat-turn', null)).toBe('Cofnąć: powtórzenie tury?');
    expect(DICTIONARY.pl.undoQuestion('next', null)).toBe('Cofnąć: „Dalej”?');
    expect(DICTIONARY.en.undoQuestion('verdict', 'Kasia')).toBe('Undo the verdict?');
    expect(DICTIONARY.en.undoQuestion('omit-song', null)).toBe('Undo "Omit song"?');
    expect(DICTIONARY.en.undoQuestion('repeat-turn', null)).toBe('Undo "Repeat turn"?');
  });
});
