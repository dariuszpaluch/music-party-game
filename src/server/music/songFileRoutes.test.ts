import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { SONG_FILE_EVENT, type SongFilePlay } from '../../shared/music';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';
import { createFakeMusic, type FakeMusic } from './fakeMusic';

const AUDIO = 'made-up audio';
const HOST_KEY = 'made-up-key';
const COOKIE = { headers: { Cookie: `mp_host_key=${HOST_KEY}` } };
const SALON = 'sonos-salon';

/** Reads the Song file events of one TV stream and answers each new one as `answer` says. */
const openTv = async (url: string, answer?: (play: SongFilePlay) => object, init: RequestInit = {}) => {
  const plays: (SongFilePlay | null)[] = [];
  const answered = new Set<string>();
  const res = await fetch(`${url}/api/host/events`, init);
  let text = '';

  const read = async (): Promise<void> => {
    let unread = '';

    for await (const chunk of res.body!.pipeThrough(new TextDecoderStream())) {
      text += chunk;
      unread += chunk;
      const events = unread.split('\n\n');
      unread = events.pop() ?? '';
      const found = events
        .filter((event) => event.startsWith(`event: ${SONG_FILE_EVENT}\n`))
        .map((event) => JSON.parse(event.slice(event.indexOf('data: ') + 'data: '.length)) as SongFilePlay | null);
      plays.push(...found);
      found.forEach((play) => {
        if (play && answer && !answered.has(play.playId)) {
          answered.add(play.playId);
          void fetch(`${url}/api/host/song-files/${play.playId}/report`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(answer(play)),
          });
        }
      });
    }
  };

  const ended = read().catch(() => undefined);

  return { plays, received: () => text, ended };
};

const playing = () => ({ result: 'playing', durationMs: 200_000 });

describe('a game with Song files (fake TV pages)', () => {
  let dir: string;
  let music: FakeMusic;
  let logged: string[];
  let party: TestParty;
  let tvs: Awaited<ReturnType<typeof openTv>>[];

  const save = (name: string): void => writeFileSync(path.join(dir, 'music', name), AUDIO);

  const writeCollection = (row: (year: number) => string): void =>
    writeFileSync(
      path.join(dir, 'files.csv'),
      ['artist,title,year,spotify,file', ...[1970, 1975, 1980, 1985, 1990].map(row)].join('\n'),
    );

  const start = async (options: Parameters<typeof startTestParty>[0] = {}): Promise<void> => {
    party = await startTestParty({
      collectionsDir: dir,
      musicDir: path.join(dir, 'music'),
      music,
      log: (line) => logged.push(line),
      ...options,
    });
  };

  const tv = async (answer?: (play: SongFilePlay) => object) => {
    const opened = await openTv(party.url, answer);
    tvs.push(opened);

    return opened;
  };

  const until = async (isTrue: () => boolean): Promise<void> => {
    const giveUpAt = Date.now() + 2_000;

    while (!isTrue()) {
      if (Date.now() > giveUpAt) {
        throw new Error(`the TV did not get it: ${JSON.stringify(tvs.map(({ plays }) => plays.at(-1)))}`);
      }

      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };

  const spotifyPlays = () => music.calls.filter(({ action }) => action === 'play');

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'song-file-routes-'));
    mkdirSync(path.join(dir, 'music'));
    music = createFakeMusic();
    logged = [];
    tvs = [];
    ['info', 'warn', 'error'].forEach((level) =>
      jest
        .spyOn(console, level as 'info')
        .mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(' '))),
    );
    writeCollection((year) => `Band,Hidden ${year},${year},https://open.spotify.com/track/S${year},hidden-${year}.mp3`);
    [1970, 1975, 1980, 1985, 1990].forEach((year) => save(`hidden-${year}.mp3`));
  });
  afterEach(async () => {
    await party.stop();
    await Promise.all(tvs.map(({ ended }) => ended));
    jest.restoreAllMocks();
    rmSync(dir, { recursive: true });
  });

  it('plays the song of a Turn on the TV at the Song start, and Spotify stays silent', async () => {
    await start();
    const { plays } = await tv(playing);
    await party.startGame({ players: ['Kasia'], collections: ['files'] });

    expect(plays.at(-1)).toMatchObject({ volume: 25, paused: false, positionMs: 30_000 });
    expect(spotifyPlays()).toEqual([]);
    expect(await party.tvView()).toMatchObject({ problem: null, songDurationMs: 200_000 });
  });

  it('sends the pause, the resume, the seek, the volume and the replay to the TV', async () => {
    await start();
    const { plays } = await tv(playing);
    await party.startGame({ players: ['Kasia'], collections: ['files'] });
    const first = plays.at(-1);

    const after = async (route: string, body?: unknown): Promise<SongFilePlay | null | undefined> => {
      const before = plays.length;
      expect((await party.send(`/api/host/${route}`, body)).ok).toBe(true);
      await until(() => plays.length > before);

      return plays.at(-1);
    };

    expect(await after('game/pause')).toMatchObject({ playId: first?.playId, paused: true });
    expect(await after('game/resume')).toMatchObject({ playId: first?.playId, paused: false });
    expect((await after('game/seek'))?.positionMs).toBeGreaterThanOrEqual(45_000);
    expect(await after('music/quiet-volume', { percent: 40 })).toMatchObject({ playId: first?.playId, volume: 40 });
    await party.endDeadline();
    await until(() => plays.at(-1)?.volume === 50);
    const replayed = await after('game/replay-song');
    expect(replayed).toMatchObject({ positionMs: 30_000, volume: 50 });
    expect(replayed?.playId).not.toBe(first?.playId);
    expect(spotifyPlays()).toEqual([]);
  });

  it('plays the Background music and a preview from the file, and follows the volume, without Spotify', async () => {
    await start();
    const { plays } = await tv(playing);
    await party.send('/api/host/collections', { picked: ['files'] });
    await until(() => plays.at(-1) !== null);
    expect(plays.at(-1)).toMatchObject({ volume: 25, positionMs: 0 });

    expect((await party.send('/api/host/music/quiet-volume', { percent: 30 })).status).toBe(200);
    await until(() => plays.at(-1)?.volume === 30);

    expect((await party.send('/api/host/songs/S1970/preview')).status).toBe(204);
    await until(() => plays.at(-1)?.volume === 50);
    expect(plays.at(-1)?.positionMs).toBeLessThan(1_000);
    expect(spotifyPlays()).toEqual([]);
  });

  it.each([
    ['the file is missing', () => rmSync(path.join(dir, 'music'), { recursive: true })],
    ['no TV page is open', () => undefined],
    ['the only TV page cannot play it', () => undefined],
  ])('plays the same Song from Spotify when %s', async (why, prepare) => {
    prepare();
    await start();

    if (why !== 'no TV page is open') {
      await tv(why === 'the file is missing' ? playing : () => ({ result: 'failed' }));
    }

    await party.startGame({ players: ['Kasia'], collections: ['files'] });
    const { songId } = (await party.game()).table!.turn.card;

    expect(spotifyPlays().at(-1)).toEqual({
      action: 'play',
      deviceId: SALON,
      trackUri: `spotify:track:${songId}`,
      positionMs: 30_000,
    });
    expect(await party.tvView()).toMatchObject({ problem: null });
  });

  it('shows the problem of the file when the Song has no other source', async () => {
    writeCollection((year) => `Band,Hidden ${year},${year},,hidden-${year}.mp3`);
    await start();
    await tv(() => ({ result: 'blocked' }));
    await party.startGame({ players: ['Kasia'], collections: ['files'] });

    expect(await party.tvView()).toMatchObject({ problem: 'sound-blocked' });
  });

  it('gives the audio of the running play, also a part of it, and 404 for any other address', async () => {
    await start();
    const { plays } = await tv(playing);
    await party.startGame({ players: ['Kasia'], collections: ['files'] });
    const audio = (id: string, headers = {}) => fetch(`${party.url}/api/host/song-files/${id}`, { headers });
    const id = plays.at(-1)!.playId;

    const whole = await audio(id);
    expect([whole.status, whole.headers.get('content-type'), await whole.text()]).toEqual([200, 'audio/mpeg', AUDIO]);
    expect(whole.headers.get('cache-control')).toBe('private, no-cache');
    const part = await audio(id, { Range: 'bytes=0-3' });
    expect([part.status, await part.text()]).toEqual([206, AUDIO.slice(0, 4)]);

    expect(await errorOf(await audio('hidden-1970.mp3'))).toEqual({ status: 404, error: 'not-found' });
    await party.send('/api/host/game/replay-song');
    expect((await audio(id)).status).toBe(404);
    const old = await party.send(`/api/host/song-files/${id}/report`, playing());
    expect(await errorOf(old)).toEqual({ status: 404, error: 'not-found' });
  });

  it.each([
    {},
    { result: 'other' },
    { result: 'playing' },
    { result: 'playing', durationMs: -1 },
    { result: 'playing', durationMs: 1e12 },
  ])('refuses the report %j', async (report) => {
    await start();
    await tv(playing);

    expect((await party.send('/api/host/song-files/any/report', report)).status).toBe(400);
  });

  it('needs the host key when one is set', async () => {
    await start({ hostKey: HOST_KEY });
    const statusOf = async (init?: RequestInit) => (await fetch(`${party.url}/api/host/song-files/any`, init)).status;

    expect([await statusOf(), await statusOf(COOKIE)]).toEqual([401, 404]);
    expect((await party.send('/api/host/song-files/any/report', playing())).status).toBe(401);
  });

  it('shows nothing of the hidden Song in an event, an answer, a header or a log line, also when the file is gone', async () => {
    await start();
    const { plays, received } = await tv(playing);
    await party.startGame({ players: ['Kasia'], collections: ['files'] });
    const { card } = (await party.game()).table!.turn;
    const url = `${party.url}/api/host/song-files/${plays.at(-1)!.playId}`;
    const answers: string[] = [];

    const read = async (request: Promise<Response>): Promise<number> => {
      const res = await request;
      answers.push(JSON.stringify([...res.headers]), await res.text());

      return res.status;
    };

    expect(await read(fetch(url))).toBe(200);
    expect(await read(fetch(url, { headers: { Range: 'bytes=900-' } }))).toBe(416);
    rmSync(path.join(dir, 'music'), { recursive: true });
    expect(await read(fetch(url))).toBe(404);
    expect(await read(party.send(`/api/host/song-files/${plays.at(-1)!.playId}/report`, playing()))).toBe(204);
    await until(() => logged.some((line) => line.includes('song-files')));

    const musicLog = logged.filter((line) => /song-files|\[music-party\]/.test(line));
    const seen = [...answers, ...musicLog, received()].join('\n');
    expect(
      ['.mp3', dir, card.title, card.sources.file!, card.songId].filter((secret) => seen.includes(secret)),
    ).toEqual([]);
  });
});
