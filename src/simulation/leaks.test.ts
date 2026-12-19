import { newGame, playerSchema, tableSchema, type Card, type GameState } from '../server/game/state';
import { AVATARS } from '../shared/avatars';
import { PLAYER_COLORS } from '../shared/game';
import type { Sim } from './harness';
import { leaksIn, noSongBeforeReveal, secretsOf } from './leaks';

const song = {
  card: { spotifyId: 'T001', title: 'Song-0005', artist: 'Artist-0005', year: 1990 },
  cover: 'https://img/5.jpg',
};
const other = { spotifyId: 'T002', title: 'Song-0007', artist: 'Artist-0007', year: 1990 };

describe('secretsOf', () => {
  it('holds the title, the Spotify id and the cover; the artist and the year too when no shown card shares them', () => {
    expect(secretsOf(song, [])).toEqual(['Song-0005', 'T001', 'https://img/5.jpg', 'Artist-0005', '"year":1990']);
  });

  it('leaves out the year or the artist that a shown card has', () => {
    expect(secretsOf(song, [other])).not.toContain('"year":1990');
    expect(secretsOf(song, [{ ...other, artist: 'Artist-0005', year: 1 }])).not.toContain('Artist-0005');
  });
});

describe('leaksIn', () => {
  it('finds a secret in a view and names the screen', () => {
    const views = { host: '{"a":1}', 'phone p1': '{"x":"Song-0005"}' };
    expect(leaksIn(secretsOf(song, []), views)).toEqual(['phone p1: Song-0005']);
  });

  it('does not take Song-0005 for a leak inside Song-0050', () => {
    expect(leaksIn(secretsOf(song, []), { host: '{"x":"Song-0050"}' })).toEqual([]);
  });
});

describe('noSongBeforeReveal', () => {
  const playerOfTheFakePhone = playerSchema.parse({
    id: 'p1',
    name: 'Gracz',
    color: PLAYER_COLORS[0],
    avatar: AVATARS[0],
    playerKey: 't',
    joinedAt: '',
  });
  const stateOf = (card: Card, step: 'placing' | 'revealed'): GameState => ({
    ...newGame(),
    phase: 'playing',
    players: [playerOfTheFakePhone],
    table: tableSchema.parse({
      collections: [],
      deck: [],
      droppedCards: [],
      order: [],
      turnIndex: 0,
      round: 1,
      turn: { playerId: 'p1', card, step, position: null, outcome: null, cover: null, problem: null },
    }),
  });
  const simWith = (phone: () => string, lastMove: () => string = () => ''): Sim =>
    ({
      joinedPlayers: [{ playerId: 'p1', playerKey: 't' }],
      read: async () => phone(),
      now: () => 0,
      get lastMove() {
        return lastMove();
      },
    }) as unknown as Sim;

  const leakingPhone = '{"x":"Song-0005"}';

  it('passes while the screens hold nothing of the song', async () => {
    await expect(
      noSongBeforeReveal(
        stateOf(song.card, 'placing'),
        simWith(() => '{}'),
      ),
    ).resolves.toBeUndefined();
  });

  it('fails when a phone holds the title of the song in play', async () => {
    await expect(
      noSongBeforeReveal(
        stateOf(song.card, 'placing'),
        simWith(() => leakingPhone),
      ),
    ).rejects.toThrow('phone p1: Song-0005');
  });

  it('is off after the reveal', async () => {
    await expect(
      noSongBeforeReveal(
        stateOf(song.card, 'revealed'),
        simWith(() => leakingPhone),
      ),
    ).resolves.toBeUndefined();
  });

  it('keeps a song that left without a reveal hidden, also after the next song is revealed', async () => {
    let phone = '{}';
    const sim = simWith(() => phone);
    await noSongBeforeReveal(stateOf(song.card, 'placing'), sim);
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
    await noSongBeforeReveal(stateOf(song.card, 'placing'), sim);
    await noSongBeforeReveal(stateOf(song.card, 'placing'), sim);
    expect(read).toHaveBeenCalledTimes(1);
    const paused = stateOf(song.card, 'placing');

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
    await noSongBeforeReveal(stateOf(song.card, 'placing'), sim);
    await noSongBeforeReveal({ ...stateOf(other, 'placing'), ...step }, sim, stateOf(song.card, 'placing'));
    lastMove = 'undo';
    await noSongBeforeReveal(stateOf(song.card, 'placing'), sim, { ...stateOf(other, 'placing'), ...step });
    lastMove = 'pause';
    const paused = stateOf(song.card, 'placing');

    if (paused.table) {
      paused.table.paused = true;
    }

    phone = leakingPhone;
    await expect(noSongBeforeReveal(paused, sim)).rejects.toThrow('phone p1: Song-0005');
    await expect(noSongBeforeReveal(stateOf(song.card, 'revealed'), sim)).resolves.toBeUndefined();
  });

  it('throws on an undo with nothing to go back to', async () => {
    let lastMove = '';
    const sim = simWith(
      () => '{}',
      () => lastMove,
    );
    await noSongBeforeReveal(stateOf(song.card, 'placing'), sim);
    lastMove = 'undo';
    await expect(noSongBeforeReveal(stateOf(song.card, 'placing'), sim)).rejects.toThrow('undo');
  });
});
