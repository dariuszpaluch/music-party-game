import { findOldWords, type NameRules } from './findOldWords';
import { EXCEPTIONS, NOT_RENAMED_YET, OLD_WORDS } from './oldWords';

const rules: NameRules = {
  oldWords: [{ word: 'seat', ticket: 'GS 05' }],
  exceptions: [],
  notRenamedYet: {},
};

const wordsIn = (text: string, path = 'src/a.ts'): string[] =>
  findOldWords([{ path, text }], rules).map(({ word }) => word);

describe('findOldWords', () => {
  test('finds an old word as a part of a name or as a word of prose', () => {
    ['seatToken', 'seat-token', 'SEAT_KEY', 'requireSeat', 'a free seat.', 'seats'].forEach((text) =>
      expect(wordsIn(text)).toEqual(['seat']),
    );
  });

  test('does not find an old word inside another word', () => {
    ['pauseAt', 'seated', 'season'].forEach((text) => expect(wordsIn(text)).toEqual([]));
  });

  test('gives the file and the line of each use', () => {
    expect(findOldWords([{ path: 'docs/a.md', text: 'one\ntwo seats\n' }], rules)).toEqual([
      { path: 'docs/a.md', line: 2, word: 'seat', ticket: 'GS 05', text: 'two seats' },
    ]);
  });
});

describe('the rules of docs/code-names.md', () => {
  const allWords = (notRenamedYet: NameRules['notRenamedYet'] = {}): NameRules => ({
    oldWords: OLD_WORDS,
    exceptions: EXCEPTIONS,
    notRenamedYet,
  });
  const usesIn = (path: string, text: string, rules = allWords()): string[] =>
    findOldWords([{ path, text }], rules).map(({ word, line }) => `${line} ${word}`);

  test('the check passes on old words that are not renamed yet', () => {
    expect(usesIn('src/a.ts', 'const seat = gapPick;', allWords(NOT_RENAMED_YET))).toEqual([]);
  });

  test('a word removed from the temporary list fails where it is still used, with the line', () => {
    const withoutSeat = Object.fromEntries(Object.entries(NOT_RENAMED_YET).filter(([word]) => word !== 'seat'));

    expect(usesIn('src/phone/seat.ts', 'const gap = 1;\nconst seatToken = gap;', allWords(withoutSeat))).toEqual([
      '0 seat',
      '2 seat',
    ]);
  });

  test('a word allowed only in some folders fails in the others', () => {
    const rules = allWords({ ...NOT_RENAMED_YET, gap: /^src\/frontend\// });

    expect(usesIn('src/frontend/a.ts', 'gap', rules)).toEqual([]);
    expect(usesIn('src/server/a.ts', 'gap', rules)).toEqual(['1 gap']);
  });

  test('skips the CSS gap property', () => {
    expect(
      usesIn('src/frontend/ui/Row.module.css', '.row {\n  gap: 8px;\n  row-gap: 2px;\n  column-gap: 4px;\n}'),
    ).toEqual([]);
    expect(usesIn('src/frontend/ui/Row.module.css', '.gapMark {}')).toEqual(['1 gap']);
  });

  test('skips the HTML disabled attribute', () => {
    expect(
      usesIn(
        'src/frontend/ui/Button.tsx',
        [
          '<button disabled={isBusy} aria-disabled="true">',
          'disabled = false,',
          "expect(button).toBeDisabled(); el.hasAttribute('disabled'); input.disabled;",
        ].join('\n'),
      ),
    ).toEqual([]);
    expect(usesIn('src/frontend/ui/Button.module.css', '.button:disabled, .button[disabled] {}')).toEqual([]);
    expect(usesIn('src/frontend/songs/Songs.tsx', '<Row disabled={disabledSongs.has(id)} />')).toEqual(['1 disabled']);
  });

  test('skips Spotify URLs and API fields, but not the song id next to them', () => {
    expect(
      usesIn(
        'decks/a.csv',
        'https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAA1?si=abc\nhttps://open.spotify.com/intl-pl/track/AAA',
      ),
    ).toEqual([]);
    expect(usesIn('src/server/music/x.ts', "play({ trackUri: 'spotify:track:1O0x', volume_percent: 5 })")).toEqual([]);
    expect(usesIn('src/server/music/x.ts', "play({ trackUri, trackId: 'spotify:track:1O0x' })")).toEqual([
      '1 track id',
      '1 track',
    ]);
  });

  test('skips the lockfile and vendor files', () => {
    expect(usesIn('pnpm-lock.yaml', 'seat: gap')).toEqual([]);
    expect(usesIn('vendor/sentry-init.js', 'const timer = gap;')).toEqual([]);
  });

  test('bans the name of the game that inspired the app outside README.md', () => {
    const name = 'Hit' + 'ster';

    expect(usesIn('README.md', `Like ${name}`)).toEqual([]);
    expect(usesIn('docs/a.md', `Like ${name}`)).toEqual(['1 game name']);
    expect(usesIn(`docs/${name.toLowerCase()}.md`, '')).toEqual(['0 game name']);
  });
});
