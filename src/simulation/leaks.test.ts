import type { Card, GameState } from '../server/game/state';
import { endedTurn } from '../server/game/turn';
import { card, lobby, runningGame } from '../server/testing/gameFixtures';
import type { Sim } from './harness';
import { leaksIn, noSongBeforeReveal, secretsOf } from './leaks';

const song = { songId: 'T001', sources: { spotifyId: 'T001' }, title: 'Song-0005', artist: 'Artist-0005', year: 1990 };
const other = { songId: 'T002', sources: { spotifyId: 'T002' }, title: 'Song-0007', artist: 'Artist-0007', year: 1990 };

describe('secretsOf', () => {
  it('holds the title and the Spotify id; the artist and the year too when no shown card shares them', () => {
    expect(secretsOf(song, [])).toEqual(['Song-0005', 'T001', 'Artist-0005', '"year":1990']);
  });

  it('holds the path of the Song file', () => {
    expect(secretsOf({ ...song, sources: { file: 'rock/a.mp3' } }, [])).toContain('rock/a.mp3');
  });

  it('leaves out the year or the artist that a shown card has', () => {
    expect(secretsOf(song, [other])).not.toContain('"year":1990');
    expect(secretsOf(song, [{ ...other, artist: 'Artist-0005', year: 1 }])).not.toContain('Artist-0005');
  });
});

describe('leaksIn', () => {
  it('finds a secret in a view and names the screen', () => {
    const views = { tv: '{"a":1}', 'phone p1': '{"x":"Song-0005"}' };
    expect(leaksIn(secretsOf(song, []), views)).toEqual(['phone p1: Song-0005']);
  });

  it('does not take Song-0005 for a leak inside Song-0050', () => {
    expect(leaksIn(secretsOf(song, []), { tv: '{"x":"Song-0050"}' })).toEqual([]);
  });
});

describe('noSongBeforeReveal', () => {
  const game = runningGame(lobby('Gracz'), [card(1, 1980), card(2, 1970)]);

  const stateOf = (card: Card, step: 'placing' | 'revealed'): GameState => {
    const turn = { ...game.table.turn, card };

    return { ...game, table: { ...game.table, turn: step === 'placing' ? turn : endedTurn(turn, 'timeout') } };
  };

  const simWith = (phone: () => string, lastMove: () => string = () => '', songFileEvents = () => ''): Sim =>
    ({
      joinedPlayers: [{ playerId: 'p1', playerKey: 't1' }],
      read: async () => phone(),
      now: () => 0,
      songFileEvents,
      get lastMove() {
        return lastMove();
      },
    }) as unknown as Sim;

  const leakingPhone = '{"x":"Song-0005"}';

  it('passes while the screens hold nothing of the song', async () => {
    await expect(
      noSongBeforeReveal(
        stateOf(song, 'placing'),
        simWith(() => '{}'),
      ),
    ).resolves.toBeUndefined();
  });

  it('fails when a phone holds the title of the song in play', async () => {
    await expect(
      noSongBeforeReveal(
        stateOf(song, 'placing'),
        simWith(() => leakingPhone),
      ),
    ).rejects.toThrow('phone p1: Song-0005');
  });

  it('fails when an event of the Song file holds the id of the song in play', async () => {
    const sim = simWith(
      () => '{}',
      () => '',
      () => '{"playId":"T001"}',
    );

    await expect(noSongBeforeReveal(stateOf(song, 'placing'), sim)).rejects.toThrow('tv song file: T001');
  });

  it('fails when a screen holds the address of a cover from a Song file before the reveal', async () => {
    const sim = simWith(() => '{"cover":"/api/covers/made-up-id"}');

    await expect(noSongBeforeReveal(stateOf(song, 'placing'), sim)).rejects.toThrow('phone p1: /api/covers/');
    await expect(noSongBeforeReveal(stateOf(song, 'revealed'), sim)).resolves.toBeUndefined();
  });

  it('is off after the reveal', async () => {
    await expect(
      noSongBeforeReveal(
        stateOf(song, 'revealed'),
        simWith(() => leakingPhone),
      ),
    ).resolves.toBeUndefined();
  });

  it('keeps a song that left without a reveal hidden, also after the next song is revealed', async () => {
    let phone = '{}';
    const sim = simWith(() => phone);
    await noSongBeforeReveal(stateOf(song, 'placing'), sim);
    await noSongBeforeReveal(stateOf(other, 'revealed'), sim);
    phone = leakingPhone;
    const paused = stateOf(other, 'revealed');

    if (paused.table) {
      paused.table.paused = true;
    }

    await expect(noSongBeforeReveal(paused, sim)).rejects.toThrow('phone p1: Song-0005');
  });

  it('reads the views again only when the turn, the pause or the joined players changed', async () => {
    const read = jest.fn(() => '{}');
    const sim = simWith(read);
    await noSongBeforeReveal(stateOf(song, 'placing'), sim);
    await noSongBeforeReveal(stateOf(song, 'placing'), sim);
    expect(read).toHaveBeenCalledTimes(1);
    const paused = stateOf(song, 'placing');

    if (paused.table) {
      paused.table.paused = true;
    }

    await noSongBeforeReveal(paused, sim);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('hides a skipped song that an undo brings back, and lets it be revealed later', async () => {
    let phone = '{}';
    let lastMove = '';
    const sim = simWith(
      () => phone,
      () => lastMove,
    );
    const step = { undo: [{} as GameState['undo'][number]] };
    await noSongBeforeReveal(stateOf(song, 'placing'), sim);
    await noSongBeforeReveal({ ...stateOf(other, 'placing'), ...step }, sim, stateOf(song, 'placing'));
    lastMove = 'undo';
    await noSongBeforeReveal(stateOf(song, 'placing'), sim, { ...stateOf(other, 'placing'), ...step });
    lastMove = 'pause';
    const paused = stateOf(song, 'placing');

    if (paused.table) {
      paused.table.paused = true;
    }

    phone = leakingPhone;
    await expect(noSongBeforeReveal(paused, sim)).rejects.toThrow('phone p1: Song-0005');
    await expect(noSongBeforeReveal(stateOf(song, 'revealed'), sim)).resolves.toBeUndefined();
  });

  it('throws on an undo with nothing to go back to', async () => {
    let lastMove = '';
    const sim = simWith(
      () => '{}',
      () => lastMove,
    );
    await noSongBeforeReveal(stateOf(song, 'placing'), sim);
    lastMove = 'undo';
    await expect(noSongBeforeReveal(stateOf(song, 'placing'), sim)).rejects.toThrow('undo');
  });
});
