import { newGame, playerSchema, tableSchema, type Card, type GameState } from '../server/game/state';
import { AVATARS } from '../shared/avatars';
import { PLAYER_COLORS } from '../shared/game';
import type { Sim } from './harness';
import { leaksIn, noSongBeforeReveal, secretsOf } from './leaks';

const song = {
  card: { trackId: 'T001', title: 'Song-0005', artist: 'Artist-0005', year: 1990 },
  cover: 'https://img/5.jpg',
};
const other = { trackId: 'T002', title: 'Song-0007', artist: 'Artist-0007', year: 1990 };

describe('secretsOf', () => {
  it('holds the title, the track id and the cover; the artist and the year too when no shown card shares them', () => {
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
  const stateOf = (card: Card, step: 'guessing' | 'revealed'): GameState => ({
    ...newGame(),
    phase: 'playing',
    // The seat of the fake phone below has a player (a phone with no player is a removed one: no view is read)
    players: [
      playerSchema.parse({
        id: 'p1',
        name: 'Gracz',
        color: PLAYER_COLORS[0],
        avatar: AVATARS[0],
        token: 't',
        joinedAt: '',
      }),
    ],
    table: tableSchema.parse({
      editions: [],
      deck: [],
      discard: [],
      order: [],
      turnIndex: 0,
      round: 1,
      turn: { playerId: 'p1', card, step, gap: null, outcome: null, cover: null, problem: null },
    }),
  });
  const simWith = (phone: () => string): Sim =>
    ({ seats: [{ playerId: 'p1', token: 't' }], read: async () => phone(), now: () => 0 }) as unknown as Sim;
  const leakingPhone = '{"x":"Song-0005"}';

  it('passes while the screens hold nothing of the song', async () => {
    await expect(
      noSongBeforeReveal(
        stateOf(song.card, 'guessing'),
        simWith(() => '{}'),
      ),
    ).resolves.toBeUndefined();
  });

  it('fails when a phone holds the title of the song in play', async () => {
    await expect(
      noSongBeforeReveal(
        stateOf(song.card, 'guessing'),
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
    await noSongBeforeReveal(stateOf(song.card, 'guessing'), sim);
    // The turn moves to another song with no reveal of the first one (a skip); that one is revealed
    await noSongBeforeReveal(stateOf(other, 'revealed'), sim);
    phone = leakingPhone;
    // The views are read again only when the game changed (here: a pause)
    const paused = stateOf(other, 'revealed');
    if (paused.table) paused.table.paused = true;
    await expect(noSongBeforeReveal(paused, sim)).rejects.toThrow('phone p1: Song-0005');
  });

  it('reads the views again only when the turn, the pause or the seats changed', async () => {
    const read = jest.fn(() => '{}');
    const sim = simWith(read);
    await noSongBeforeReveal(stateOf(song.card, 'guessing'), sim);
    await noSongBeforeReveal(stateOf(song.card, 'guessing'), sim);
    expect(read).toHaveBeenCalledTimes(1);
    const paused = stateOf(song.card, 'guessing');
    if (paused.table) paused.table.paused = true;
    await noSongBeforeReveal(paused, sim);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('hides a skipped song that an undo brings back, and lets it be revealed later', async () => {
    let phone = '{}';
    const sim = simWith(() => phone);
    const step = { undo: [{} as GameState['undo'][number]] };
    await noSongBeforeReveal(stateOf(song.card, 'guessing'), sim);
    // The skip: another song comes, the first one left with no reveal
    await noSongBeforeReveal({ ...stateOf(other, 'guessing'), ...step }, sim, stateOf(song.card, 'guessing'));
    // The undo: the first song is in play again
    sim.lastMove = 'undo';
    await noSongBeforeReveal(stateOf(song.card, 'guessing'), sim, { ...stateOf(other, 'guessing'), ...step });
    // A game that went on (a pause changes what the views show): the views are read again
    sim.lastMove = 'pause';
    const paused = stateOf(song.card, 'guessing');
    if (paused.table) paused.table.paused = true;
    phone = leakingPhone;
    await expect(noSongBeforeReveal(paused, sim)).rejects.toThrow('phone p1: Song-0005');
    // Its reveal is a reveal: the song is not "gone"
    await expect(noSongBeforeReveal(stateOf(song.card, 'revealed'), sim)).resolves.toBeUndefined();
  });

  it('throws on an undo with nothing to go back to', async () => {
    const sim = simWith(() => '{}');
    await noSongBeforeReveal(stateOf(song.card, 'guessing'), sim);
    sim.lastMove = 'undo';
    await expect(noSongBeforeReveal(stateOf(song.card, 'guessing'), sim)).rejects.toThrow('undo');
  });
});
