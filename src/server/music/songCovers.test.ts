import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { KvStore } from '../core';
import { startedGame } from '../testing/gameFixtures';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
const SPOTIFY_COVER = 'https://i.scdn.co/image/made-up';
const FILE_COVER = /^\/api\/covers\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const YEARS = [1970, 1975, 1980, 1985, 1990];

describe('the cover of the Reveal in a game with Song files', () => {
  let dir: string;
  let store: KvStore;
  let party: TestParty;
  let readCover: jest.Mock<Promise<Uint8Array | null>, [string]>;
  let spotifyCovers: jest.Mock<Promise<string | null>, [string]>;

  const writeCollection = (spotifyOf: (year: number) => string): void =>
    writeFileSync(
      path.join(dir, 'files.csv'),
      [
        'artist,title,year,spotify,file',
        ...YEARS.map((year) => `Band,Hidden ${year},${year},${spotifyOf(year)},hidden-${year}.mp3`),
      ].join('\n'),
    );

  const startServer = async (hostKey?: string): Promise<void> => {
    party = await startTestParty({
      store,
      collectionsDir: dir,
      musicDir: path.join(dir, 'music'),
      readCover,
      covers: spotifyCovers,
      stealMs: 0,
      hostKey,
    });
  };

  const startServerAgain = async (): Promise<void> => {
    await party.stop();
    await startServer();
  };

  const start = () => party.startGame({ players: ['Kasia', 'Ola'], collections: ['files'] });
  const shownCover = async () => (await party.tvView()).table?.turn.reveal?.cover;

  const until = async (isTrue: () => Promise<boolean>): Promise<void> => {
    const giveUpAt = Date.now() + 2_000;

    while (!(await isTrue())) {
      if (Date.now() > giveUpAt) {
        throw new Error(`the cover did not come, the TV shows: ${await shownCover()}`);
      }

      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };

  const nextCover = async (old: string | null = null): Promise<string> => {
    await until(async () => ![undefined, null, old].includes(await shownCover()));

    return (await shownCover())!;
  };

  const statusOf = async (address: string): Promise<number> => (await fetch(`${party.url}${address}`)).status;

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'song-covers-'));
    mkdirSync(path.join(dir, 'music'));
    YEARS.forEach((year) => writeFileSync(path.join(dir, 'music', `hidden-${year}.mp3`), 'made-up audio'));
    writeCollection((year) => `https://open.spotify.com/track/S${year}`);
    store = new KvStore(':memory:');
    readCover = jest.fn(async (_file: string): Promise<Uint8Array | null> => PNG);
    spotifyCovers = jest.fn(async (_spotifyId: string): Promise<string | null> => SPOTIFY_COVER);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await startServer();
  });
  afterEach(async () => {
    await party.stop();
    store.close();
    jest.restoreAllMocks();
    rmSync(dir, { recursive: true });
  });

  it('comes from the file, without a request to Spotify, at an address that says nothing of the Song', async () => {
    const [kasia] = await start();
    await party.endDeadline();
    const address = await nextCover();

    expect(address).toMatch(FILE_COVER);
    expect((await party.phoneView(kasia)).table?.turn.reveal?.cover).toBe(address);
    expect(spotifyCovers).not.toHaveBeenCalled();
    const { card } = startedGame(await party.game()).table.turn;
    expect(readCover.mock.calls).toEqual([[path.join(dir, 'music', card.sources.file!)]]);

    const res = await fetch(`${party.url}${address}`);
    expect(Buffer.from(await res.arrayBuffer())).toEqual(PNG);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('private, no-cache');
  });

  it('is not read and has no address before the Reveal', async () => {
    const [kasia] = await start();

    const views = JSON.stringify([await party.tvView(), await party.phoneView(kasia), await party.game()]);
    expect(views).not.toContain('/api/covers/');
    expect(readCover).not.toHaveBeenCalled();
  });

  it('needs no host key, and an unknown address is a 404', async () => {
    await party.stop();
    await startServer('made-up-key');

    expect(await errorOf(await fetch(`${party.url}/api/covers/hidden-1970.mp3`))).toEqual({
      status: 404,
      error: 'not-found',
    });
  });

  it.each([
    ['has no cover', async () => null],
    ['has a cover of another type', async () => SVG],
    [
      'is broken',
      async () => {
        throw new Error('broken');
      },
    ],
  ])('comes from Spotify when the file %s', async (_what, read) => {
    readCover.mockImplementation(read);
    await start();
    await party.endDeadline();

    expect(await nextCover()).toBe(SPOTIFY_COVER);
  });

  it('is missing when the file has none and the Song has no link', async () => {
    writeCollection(() => '');
    readCover.mockResolvedValue(null);
    await start();
    await party.endDeadline();
    await until(async () => readCover.mock.calls.length > 0);
    await party.send('/api/host/game/retry');

    expect(await shownCover()).toBeNull();
    expect(spotifyCovers).not.toHaveBeenCalled();
  });

  it('shows again after a server restart in the Reveal, at a new address', async () => {
    await start();
    await party.endDeadline();
    const old = await nextCover();
    await startServerAgain();
    const address = await nextCover(old);

    expect(address).toMatch(FILE_COVER);
    expect([await statusOf(old), await statusOf(address)]).toEqual([404, 200]);
  });

  it.each([
    ['comes from Spotify', 'https://open.spotify.com/track/S', SPOTIFY_COVER],
    ['is missing for a Song without a link', '', null],
  ])('%s after a restart when the file is gone', async (_what, link, expected) => {
    writeCollection((year) => link && `${link}${year}`);
    await start();
    await party.endDeadline();
    expect(await nextCover()).toMatch(FILE_COVER);
    rmSync(path.join(dir, 'music'), { recursive: true });
    await startServerAgain();

    await until(async () => (await shownCover()) === expected);
  });

  it('shows again after an Undo of "Next"', async () => {
    await start();
    await party.endDeadline();
    await nextCover();
    await party.send('/api/host/game/next');
    expect(await shownCover()).toBeUndefined();

    const { move, depth } = (await party.tvView()).undo!;
    expect((await party.send('/api/host/game/undo', { move, depth })).status).toBe(204);

    expect(await statusOf(await nextCover())).toBe(200);
  });

  it('stays after an Undo of a move that came before the cover', async () => {
    let finish = (_bytes: Uint8Array): void => undefined;
    readCover.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const [kasia, ola] = await start();
    const active = startedGame(await party.game()).table.turn.playerId === kasia.playerId ? kasia : ola;
    await party.send('/api/player/answer', { position: 0 }, active);
    const { turnId } = (await party.tvView()).table!.turn.reveal!;
    expect((await party.send('/api/host/game/verdict', { accepted: true, turnId })).status).toBe(204);
    finish(PNG);
    const address = await nextCover();

    const { move, depth } = (await party.tvView()).undo!;
    expect(move).toBe('verdict');
    expect((await party.send('/api/host/game/undo', { move, depth })).status).toBe(204);

    expect(await shownCover()).toBe(address);
  });

  it('is dropped with "End game"', async () => {
    await start();
    await party.endDeadline();
    const address = await nextCover();
    expect(await statusOf(address)).toBe(200);

    await party.send('/api/host/game/end-game');

    expect(await statusOf(address)).toBe(404);
  });

  it('asks Spotify for nothing when the file answers after "End game"', async () => {
    let finish = (_bytes: null): void => undefined;
    readCover.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await start();
    await party.endDeadline();
    await until(async () => readCover.mock.calls.length > 0);
    await party.send('/api/host/game/end-game');
    finish(null);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(spotifyCovers).not.toHaveBeenCalled();
  });

  it('does not hold the game while the file is slow, and never shows on a later Turn', async () => {
    let finish = (_bytes: Uint8Array): void => undefined;
    readCover.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const [kasia, ola] = await start();
    const active = startedGame(await party.game()).table.turn.playerId === kasia.playerId ? kasia : ola;

    expect((await party.send('/api/player/answer', { position: 0 }, active)).status).toBe(204);
    expect((await party.tvView()).table?.turn.reveal?.card.title).toMatch(/^Hidden/);
    expect((await party.send('/api/host/game/next')).status).toBe(204);
    await party.endDeadline();
    const second = await nextCover();
    finish(PNG);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(await shownCover()).toBe(second);
    expect(await statusOf(second)).toBe(200);
  });
});
