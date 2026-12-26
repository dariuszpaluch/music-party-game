import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { MAX_SONG_TEXT } from '../../shared/songs';
import { createSongFiles, type ReadCover, type ReadTags, type SongFileData } from './songFiles';

const noTags: ReadTags = async () => ({});

const COMPOSED = 'zesp\u00f3\u0142/\u017c\u00f3\u0142\u0107.mp3';
const DECOMPOSED = 'zespo\u0301\u0142/z\u0307o\u0301\u0142c\u0301.mp3';

describe('find a Song file', () => {
  let root: string;
  let dir: string;
  let warn: jest.SpyInstance;

  const save = (file: string, folder = dir): string => {
    const saved = path.join(folder, file);
    mkdirSync(path.dirname(saved), { recursive: true });
    writeFileSync(saved, 'x');

    return saved;
  };

  const find = (file: string): Promise<string | null> => createSongFiles({ dir, readTags: noTags }).find(file);

  beforeEach(() => {
    root = realpathSync(mkdtempSync(path.join(tmpdir(), 'song-files-')));
    dir = path.join(root, 'music');
    mkdirSync(dir);
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    rmSync(root, { recursive: true });
  });

  it.each(['mp3', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'MP3'])('finds a file of the type %s', async (type) => {
    const saved = save(`rock/song.${type}`);
    expect(await find(`rock/song.${type}`)).toBe(saved);
    expect(warn).not.toHaveBeenCalled();
  });

  it('finds a path with `\\`', async () => {
    const saved = save('rock/song.mp3');
    expect(await find('rock\\song.mp3')).toBe(saved);
  });

  it('finds a name whose letters have the other Unicode form', async () => {
    const saved = save(DECOMPOSED);
    expect(await find(COMPOSED)).toBe(saved);
    rmSync(saved);
    rmSync(path.dirname(saved), { recursive: true });
    const other = save(COMPOSED);
    expect(await find(DECOMPOSED)).toBe(other);
  });

  it('finds a link that stays in the folder, also when the folder itself is a link', async () => {
    const saved = save('rock/song.mp3');
    symlinkSync(saved, path.join(dir, 'link.mp3'));
    symlinkSync(dir, path.join(root, 'music-link'));
    expect(await createSongFiles({ dir: path.join(root, 'music-link'), readTags: noTags }).find('link.mp3')).toBe(
      saved,
    );
  });

  it('refuses every way out of the folder', async () => {
    const outside = save('outside.mp3', root);
    save('music-2/song.mp3', root);
    save('rock/song.mp3');
    symlinkSync(outside, path.join(dir, 'link.mp3'));
    symlinkSync(path.join(root, 'music-2'), path.join(dir, 'folder'));
    const paths = [
      '../outside.mp3',
      '..\\outside.mp3',
      'rock/../../outside.mp3',
      '../music-2/song.mp3',
      outside,
      path.join(dir, 'rock/song.mp3'),
      'link.mp3',
      'folder/song.mp3',
    ];
    expect(await Promise.all(paths.map(find))).toEqual(paths.map(() => null));
  });

  it('refuses what is not a music file', async () => {
    save('notes.txt');
    save('mp3');
    mkdirSync(path.join(dir, 'folder.mp3'));
    symlinkSync(path.join(dir, 'notes.txt'), path.join(dir, 'notes.mp3'));
    const paths = ['notes.txt', 'mp3', 'folder.mp3', 'notes.mp3', 'notes.txt\0.mp3', '', '.'];
    expect(await Promise.all(paths.map(find))).toEqual(paths.map(() => null));
  });

  it('gives null for each file when the folder is missing', async () => {
    expect(await createSongFiles({ dir: path.join(root, 'none'), readTags: noTags }).find('song.mp3')).toBeNull();
  });

  it('logs each missing or refused path once, in one line, and finds the file when it comes later', async () => {
    const songFiles = createSongFiles({ dir, readTags: noTags });
    await songFiles.find('rock/added.mp3');
    await songFiles.find('rock\\added.mp3');
    await songFiles.find('../a\nfake line.mp3');
    await songFiles.find('../a\nfake line.mp3');
    expect(warn.mock.calls).toEqual([
      ['[music-party] Song file "rock/added.mp3" is not used: ENOENT'],
      ['[music-party] Song file "../a\\nfake line.mp3" is not used: it is outside MUSIC_DIR or is not a music file'],
    ]);

    const saved = save('rock/added.mp3');
    expect(await songFiles.find('rock/added.mp3')).toBe(saved);
  });
});

describe('the data from the tags of a Song file', () => {
  let dir: string;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'song-files-')));
    writeFileSync(path.join(dir, 'song.mp3'), 'x');
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    rmSync(dir, { recursive: true });
  });

  const dataOf = (tags: SongFileData): Promise<SongFileData | null> =>
    createSongFiles({ dir, readTags: async () => tags }).data('song.mp3');

  it('gives the title, the artist and the year of the file that `find` finds', async () => {
    const readTags = jest.fn(async () => ({ title: ' Made-up Song ', artist: 'Made-up Band', year: 1984 }));
    expect(await createSongFiles({ dir, readTags }).data('song.mp3')).toEqual({
      title: 'Made-up Song',
      artist: 'Made-up Band',
      year: 1984,
    });
    expect(readTags.mock.calls).toEqual([[path.join(dir, 'song.mp3')]]);
  });

  it.each([0, 84, 999, 10_000, -1984, 1984.5, NaN])('leaves out the year %s: it is not four digits', async (year) => {
    expect(await dataOf({ title: 'Made-up Song', year })).toEqual({ title: 'Made-up Song' });
  });

  it('leaves out an empty title and artist', async () => {
    expect(await dataOf({ title: '', artist: '  ', year: 1984 })).toEqual({ year: 1984 });
  });

  it('makes one line of a text with line breaks and control characters', async () => {
    expect(await dataOf({ title: '\0Made-up\r\nSong\u001b', artist: '\tMade-up\u2028\u0085Band\n' })).toEqual({
      title: 'Made-up Song',
      artist: 'Made-up Band',
    });
    expect(await dataOf({ title: '\0\n', artist: '\u0007' })).toEqual({});
  });

  it('cuts a long text, and leaves no half of a character or space at the end', async () => {
    const start = 'x'.repeat(MAX_SONG_TEXT - 1);
    expect(await dataOf({ title: `\n${start}yz`, artist: `${start}y` })).toEqual({
      title: `${start}y`,
      artist: `${start}y`,
    });
    expect(await dataOf({ title: `${start}\u{1f3b5}`, artist: `${start} z` })).toEqual({ title: start, artist: start });
  });

  it('gives null for a missing file, and does not read tags', async () => {
    const readTags = jest.fn(noTags);
    expect(await createSongFiles({ dir, readTags }).data('none.mp3')).toBeNull();
    expect(readTags).not.toHaveBeenCalled();
  });

  it('gives null and logs one line when the tags are broken, and still finds the file', async () => {
    const readTags = async (): Promise<SongFileData> => {
      throw new Error('bad\ntag');
    };

    const songFiles = createSongFiles({ dir, readTags });
    expect([await songFiles.data('song.mp3'), await songFiles.data('song.mp3')]).toEqual([null, null]);
    expect(await songFiles.find('song.mp3')).toBe(path.join(dir, 'song.mp3'));
    expect(warn.mock.calls).toEqual([
      ['[music-party] The tags of the Song file "song.mp3" cannot be read: "Error: bad\\ntag"'],
    ]);
  });
});

describe('the cover in a Song file', () => {
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2];
  const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2];
  const WEBP = [...Buffer.from('RIFF\x10\0\0\0WEBPVP8 ', 'latin1')];
  const FIVE_MB = 5 * 1024 * 1024;
  let dir: string;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'song-files-')));
    writeFileSync(path.join(dir, 'song.mp3'), 'x');
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    rmSync(dir, { recursive: true });
  });

  const songFiles = (readCover: ReadCover) => createSongFiles({ dir, readTags: noTags, readCover });
  const coverOf = (bytes: Uint8Array | null) => songFiles(async () => bytes).cover('song.mp3');

  it.each([
    ['image/png', PNG],
    ['image/jpeg', JPEG],
    ['image/webp', WEBP],
  ])('gives the type %s of the first bytes of the image', async (type, bytes) => {
    const cover = await coverOf(Uint8Array.from(bytes));

    expect(cover?.type).toBe(type);
    expect([...cover!.bytes]).toEqual(bytes);
  });

  it.each([
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['a GIF', Buffer.from('GIF89a')],
    ['a RIFF file that is not WebP', Buffer.from('RIFF\x10\0\0\0WAVEfmt ', 'latin1')],
    ['a cut image', Uint8Array.from(PNG.slice(0, 4))],
    ['no bytes', new Uint8Array()],
    ['more than 5 MB', Buffer.concat([Buffer.from(JPEG), Buffer.alloc(FIVE_MB)])],
  ])('gives null for %s and logs it once', async (_what, bytes) => {
    const files = songFiles(async () => bytes);

    expect([await files.cover('song.mp3'), await files.cover('song.mp3')]).toEqual([null, null]);
    expect(warn.mock.calls).toEqual([
      ['[music-party] The cover of the Song file "song.mp3" is not used: it must be JPEG, PNG or WebP, at most 5 MB'],
    ]);
  });

  it('gives null without a log line when the file has no cover', async () => {
    expect(await coverOf(null)).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives null for a missing file, and reads nothing', async () => {
    const readCover = jest.fn(async () => Uint8Array.from(PNG));
    expect(await songFiles(readCover).cover('none.mp3')).toBeNull();
    expect(readCover).not.toHaveBeenCalled();
  });

  it('gives null and logs one line for a broken file, also when its tags are broken too', async () => {
    const fail = async (): Promise<never> => {
      throw new Error('bad file');
    };

    const files = createSongFiles({ dir, readTags: fail, readCover: fail });
    expect([await files.data('song.mp3'), await files.cover('song.mp3')]).toEqual([null, null]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
