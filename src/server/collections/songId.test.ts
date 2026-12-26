import { songFilePathOf, songIdOf } from './songId';

describe('songIdOf', () => {
  it('gives the Spotify id when the Song has one', () => {
    expect(songIdOf({ spotifyId: 'T1' })).toBe('T1');
    expect(songIdOf({ spotifyId: 'T1', file: 'rock/song.mp3' })).toBe('T1');
  });

  it('gives `file` and the start of the SHA-256 of the path when the Song has only a file', () => {
    expect(songIdOf({ file: 'abc' })).toBe('fileba7816bf8f01cfea414140de5dae2223');
  });

  it('gives different ids to different paths', () => {
    expect(songIdOf({ file: 'rock/song.mp3' })).not.toBe(songIdOf({ file: 'pop/song.mp3' }));
  });

  it('gives the same id to a path with `\\` and with `/`', () => {
    expect(songIdOf({ file: 'rock\\song.mp3' })).toBe(songIdOf({ file: 'rock/song.mp3' }));
  });

  it('gives the same id to both Unicode forms of Polish letters', () => {
    const composed = 'zesp\u00f3\u0142/\u017c\u00f3\u0142\u0107.mp3';
    const decomposed = 'zespo\u0301\u0142/z\u0307o\u0301\u0142c\u0301.mp3';
    expect(decomposed).not.toBe(composed);
    expect(songIdOf({ file: decomposed })).toBe(songIdOf({ file: composed }));
  });

  it('gives no id without a source', () => {
    expect(songIdOf({})).toBeUndefined();
  });
});

describe('songFilePathOf', () => {
  it('writes the path with `/` and drops the spaces around it', () => {
    expect(songFilePathOf('\u00a0rock\\old songs\\song.mp3 ')).toBe('rock/old songs/song.mp3');
  });
});
