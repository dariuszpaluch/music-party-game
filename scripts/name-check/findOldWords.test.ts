import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { findOldWords, type NameRules } from './findOldWords';
import { EXCEPTIONS, OLD_WORDS } from './oldWords';

const rules: NameRules = {
  oldWords: [{ word: 'seat', ticket: 'GS 05' }],
  exceptions: [],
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
  const allWords: NameRules = { oldWords: OLD_WORDS, exceptions: EXCEPTIONS };
  const usesIn = (path: string, text: string): string[] =>
    findOldWords([{ path, text }], allWords).map(({ word, line }) => `${line} ${word}`);

  test('every old word fails in a source file', () => {
    const name = 'Hit' + 'ster';

    const uses = usesIn('src/a.ts', OLD_WORDS.map(({ word }) => (word === 'game name' ? name : word)).join('\n'));

    OLD_WORDS.forEach(({ word }, index) => expect(uses).toContain(`${index + 1} ${word}`));
  });

  test('an old word fails where it is used, with the file and the line', () => {
    expect(usesIn('src/tv/hostGame.ts', 'const turn = 1;\nconst hostGameMark = turn;')).toEqual([
      '0 host game',
      '2 host game',
    ]);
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
          "expect(button).toBeDisabled(); el.hasAttribute('disabled');",
          "await page.screenshot({ animations: 'disabled' });",
        ].join('\n'),
      ),
    ).toEqual([]);
    expect(usesIn('src/frontend/ui/Button.test.tsx', 'expect(button.disabled).toBe(true);')).toEqual([]);
    expect(
      usesIn('src/frontend/ui/Button.module.css', '/* Disabled */ .button:disabled, .button[disabled] {}'),
    ).toEqual([]);
    expect(usesIn('src/frontend/songs/Songs.tsx', '<Row disabled={disabledSongs.has(id)} />')).toEqual(['1 disabled']);
    expect(usesIn('src/frontend/songs/Songs.tsx', '{t.songsCount(data.scope, data.disabled)}')).toEqual(['1 disabled']);
    expect(usesIn('src/server/songs/x.ts', "if (song.disabled || el.hasAttribute('enabled')) {}")).toEqual([
      '1 disabled',
      '1 enabled',
    ]);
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
    ]);
  });

  test('gives a longer old word once, not also the old word inside it', () => {
    expect(usesIn('src/a.ts', 'const trackIds = picksMb;')).toEqual(['1 track id', '1 picks mb']);
    expect(usesIn('src/a.ts', 'trackId of a track')).toEqual(['1 track id', '1 track']);
  });

  test('skips the lockfile and vendor files', () => {
    expect(usesIn('pnpm-lock.yaml', 'seat: gap')).toEqual([]);
    expect(usesIn('vendor/sentry-init.js', 'const timer = gap;')).toEqual([]);
  });

  test('bans the name of the game that inspired the app outside README.md and the song list links', () => {
    const name = 'Hit' + 'ster';

    expect(usesIn('README.md', `Like ${name}`)).toEqual([]);
    expect(
      usesIn(
        'docs/collections.md',
        `https://${name.toLowerCase()}.jumboplay.com/a.json\nhttps://github.com/andygruber/songseeker-${name.toLowerCase()}-playlists\nLike ${name}`,
      ),
    ).toEqual(['3 game name']);
    expect(usesIn('docs/a.md', `Like ${name}`)).toEqual(['1 game name']);
    expect(usesIn(`docs/${name.toLowerCase()}.md`, '')).toEqual(['0 game name']);
    ['pnpm-lock.yaml', 'vendor/a.js', 'docs/code-names.md', 'scripts/name-check/a.ts'].forEach((path) =>
      expect(usesIn(path, `Like ${name}`)).toEqual(['1 game name']),
    );
    expect(usesIn('GLOSSARY.md', `_Avoid_: ${name}`)).toEqual(['1 game name']);
  });

  test('skips other senses only as narrow text, not the renamed sense in the same file', () => {
    expect(usesIn('src/server/app.test.ts', 'after a server restart\n/game/restart')).toEqual(['2 restart']);
    expect(usesIn('src/frontend/phone/PhoneGame.tsx', 'skip.enabled\nsong.enabled')).toEqual(['2 enabled']);
    expect(usesIn('src/frontend/ui/RangeControl.tsx', 'pending.current\ntable.pending')).toEqual(['2 pending']);
    expect(usesIn('GLOSSARY.md', 'the **Host** picks the **Collections**')).toEqual([]);
  });
});

describe('the old names of docs/code-names.md', () => {
  const doc = readFileSync(join(__dirname, '../../docs/code-names.md'), 'utf8');
  const section = (heading: string): string => doc.split(`\n${heading}\n`)[1].split(/\n#/)[0];
  const namesIn = (text: string): string[] =>
    [...text.matchAll(/`([^`]+)`|"([^"]+)"/g)].map(([, code, prose]) => code ?? prose);

  const PLACES_OF_A_RENAME = [
    'game',
    'POST /years/check',
    'POST /songs/:spotifyId',
    'SONG_SOURCES',
    'YearStatus',
    'SongEditDialog.tsx',
    'actionLog.ts',
    'PlayerRow',
    'EndChart',
    'gameLog.ts',
    'ClockKind',
    'HostStep',
    'createMusicRoutes',
    'useMusic',
    'SongControls',
    'GoOn',
    'gameRoutes.ts',
    'PhoneGame.tsx',
    'StealOffer.tsx',
    'StealInfo.tsx',
    'TimeField',
    'turn.ts',
    'TurnMain.tsx',
    'RevealMain.tsx',
    'steal.test.ts',
    'stealRoutes.test.ts',
    'e2e/table.ts',
    'HostPlayPanel.tsx',
    'stealMoves.ts',
    'stealRules.ts',
    'endMoves.ts',
    'pauseProbes.ts',
    'StealDone',
    'PositionButton',
    'stealWindowOpens',
    'hub.ts',
    'app.ts',
    'clickLog.ts',
    'turnLayout.ts',
    'simulation/leaks.ts',
  ];

  test('every old name of the Renames table fails the check, or the docs say the check cannot see it', () => {
    const oldNames = section('## Renames')
      .split('\n')
      .filter((line) => line.startsWith('| ') && !/^\| (Old word|---) /.test(line))
      .flatMap((line) => namesIn(line.split(' | ')[0]));
    const unseen = new Set([...namesIn(section('### Names the check cannot see')), ...PLACES_OF_A_RENAME]);
    const rulesWithoutExceptions: NameRules = { oldWords: OLD_WORDS, exceptions: [] };
    const foundLines = new Set(
      findOldWords([{ path: 'src/a.ts', text: oldNames.join('\n') }], rulesWithoutExceptions).map(({ line }) => line),
    );

    expect(oldNames).toContain('wrongLock');
    expect(oldNames.filter((name, index) => !unseen.has(name) && !foundLines.has(index + 1))).toEqual([]);
  });
});
