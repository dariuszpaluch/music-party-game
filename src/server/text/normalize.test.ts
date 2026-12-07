import {
  artistMatches,
  artistNames,
  normalizeArtist,
  normalizeTitle,
  primaryArtist,
  primaryArtistWords,
} from './normalize';

describe('normalizeTitle', () => {
  it.each([
    ['The Whole of the Moon - 2004 Remaster', 'the whole of the moon'],
    ['Bawmy Się ( Radio Edit)', 'bawmy sie'],
    ['Skyfall [From "Skyfall"]', 'skyfall'],
    ['Lose Yourself (feat. Someone) - Remix', 'lose yourself'],
    ['Lose Yourself feat. Someone', 'lose yourself'],
    ['Słodkiego, miłego życia', 'slodkiego milego zycia'],
    ["Don't Stop Me Now", 'dont stop me now'],
    ['Bad, Bad Leroy Brown', 'bad bad leroy brown'],
  ])('%s -> %s', (raw, expected) => {
    expect(normalizeTitle(raw)).toBe(expected);
  });

  it('keeps a title that is only a bracket', () => {
    expect(normalizeTitle('(Remember Me)')).toBe('remember me');
  });
});

describe('normalizeArtist', () => {
  it.each([
    ['The Waterboys', 'waterboys'],
    ['Łzy', 'lzy'],
    ['AC/DC', 'acdc'],
    ['Beyoncé feat. Jay-Z', 'beyonce'],
  ])('%s -> %s', (raw, expected) => {
    expect(normalizeArtist(raw)).toBe(expected);
  });
});

describe('primaryArtist and artistMatches', () => {
  it('takes the first of several artists', () => {
    expect(primaryArtist('Jay-Z & Alicia Keys')).toBe('jayz');
    expect(primaryArtist('Wilki, Robert Gawliński')).toBe('wilki');
  });

  it('gives search words with the punctuation as spaces', () => {
    expect(primaryArtistWords('Jay-Z & Alicia Keys')).toBe('jay z');
    expect(primaryArtistWords('AC/DC')).toBe('ac dc');
  });

  it('matches when the main artist is the same', () => {
    expect(artistMatches('Jay-Z & Alicia Keys', 'JAY-Z feat. Alicia Keys')).toBe(true);
    expect(artistMatches('The Waterboys', 'Waterboys')).toBe(true);
    expect(artistMatches('ABBA', 'Boney M.')).toBe(false);
  });
});

describe('artistNames', () => {
  it.each([
    ['Icona Pop, Charli xcx', ['icona pop', 'charli xcx']],
    ['Earth, Wind & Fire', ['earth', 'wind', 'fire']],
    ['Madonna feat. Justin Timberlake', ['madonna', 'justin timberlake']],
    ['Hero (Feat. Josey Scott)', ['hero', 'josey scott']],
    ['A X B', ['a', 'b']],
  ])('%s', (raw, expected) => {
    expect(artistNames(raw)).toEqual(expected);
  });
});
