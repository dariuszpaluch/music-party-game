import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import type { CollectionPickStatus } from '../../shared/collections';
import {
  SONG_FILE_EVENT,
  type MusicProblem,
  type MusicStatus,
  type SongFileEvent,
  type SongFilePlay,
} from '../../shared/music';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';
import { createFakeMusic, fakeTrack, type FakeMusic } from './fakeMusic';
import { MusicError } from './musicPlayer';

const AUDIO = 'made-up audio';
const HOST_KEY = 'made-up-key';
const COOKIE = { headers: { Cookie: `mp_host_key=${HOST_KEY}` } };
const SALON = 'sonos-salon';

/** Reads the Song file events of one TV stream and answers each new one as `answer` says. */
const openTv = async (url: string, answer?: (play: SongFilePlay) => object, init: RequestInit = {}) => {
  const plays: SongFileEvent[] = [];
  const answered = new Set<string>();
  const stream = new AbortController();
  const res = await fetch(`${url}/api/host/events`, {
    ...init,
    signal: stream.signal,
  });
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
        .map((event) => JSON.parse(event.slice(event.indexOf('data: ') + 'data: '.length)) as SongFileEvent);
      plays.push(...found);
      found.forEach((play) => {
        if (play && answer && !answered.has(play.playId)) {
          answered.add(play.playId);
          void fetch(`${url}/api/host/song-files/${play.playId}/report`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...answer(play), tvId: play.tvId }),
          });
        }
      });
    }
  };

  const ended = read().catch(() => undefined);

  return { plays, received: () => text, ended, close: () => stream.abort() };
};

const TV_ID = '00000000-0000-4000-8000-000000000000';
const playing = () => ({ tvId: TV_ID, result: 'playing', durationMs: 200_000 });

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

  const waitForProblem = async (problem: MusicProblem | null): Promise<void> => {
    const giveUpAt = Date.now() + 2_000;

    while ((await party.game()).table!.turn.problem !== problem && Date.now() < giveUpAt) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    expect((await party.game()).table!.turn.problem).toBe(problem);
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

    expect(plays.at(-1)).toMatchObject({ volume: 25, isPaused: false, positionMs: 30_000 });
    expect(spotifyPlays()).toEqual([]);
    expect(await party.tvView()).toMatchObject({ problem: null, songDurationMs: 200_000 });
  });

  it('sends the pause, the resume, the seek, the volume and the replay to the TV', async () => {
    await start();
    const { plays } = await tv(playing);
    await party.startGame({ players: ['Kasia'], collections: ['files'] });
    const first = plays.at(-1);

    const after = async (route: string, body?: unknown): Promise<SongFileEvent | undefined> => {
      const before = plays.length;
      expect((await party.send(`/api/host/${route}`, body)).ok).toBe(true);
      await until(() => plays.length > before);

      return plays.at(-1);
    };

    expect(await after('game/pause')).toMatchObject({ playId: first?.playId, isPaused: true });
    expect(await after('game/resume')).toMatchObject({ playId: first?.playId, isPaused: false });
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

  it('starts the song of the Turn when the host turns the sound on and asks for it again', async () => {
    writeCollection((year) => `Band,Hidden ${year},${year},,hidden-${year}.mp3`);
    await start();
    let isBlocked = true;
    const { plays } = await tv(() => (isBlocked ? { result: 'blocked' } : playing()));
    await party.startGame({ players: ['Kasia'], collections: ['files'] });
    isBlocked = false;
    expect((await party.send('/api/host/game/retry')).status).toBe(204);

    expect(plays.at(-1)).toMatchObject({ positionMs: 30_000, isPaused: false });
    expect(await party.tvView()).toMatchObject({
      problem: null,
      songDurationMs: 200_000,
    });
  });

  it('gives a reloaded TV the song from the place of now, also after a seek and in a Pause, and Spotify stays silent', async () => {
    await start();
    const first = await tv(playing);
    await party.startGame({ players: ['Kasia'], collections: ['files'] });
    const { playId } = first.plays.at(-1)!;
    await party.send('/api/host/game/seek');
    first.close();
    await until(() => logged.some((line) => line.includes('TV left')));

    const reloaded = await tv(() => ({ result: 'blocked' }));
    await until(() => reloaded.plays.length > 0);
    expect(reloaded.plays).toMatchObject([{ playId, isPaused: false }]);
    expect(reloaded.plays[0]!.positionMs).toBeGreaterThanOrEqual(45_000);
    expect(reloaded.plays[0]!.positionMs).toBeLessThan(48_000);

    await party.send('/api/host/game/pause');
    await until(() => reloaded.plays.at(-1)?.isPaused === true);
    const third = await tv(playing);
    await until(() => third.plays.length > 0);
    expect(third.plays).toMatchObject([{ playId, isPaused: true, positionMs: reloaded.plays.at(-1)!.positionMs }]);
    expect(spotifyPlays()).toEqual([]);
    expect(await party.tvView()).toMatchObject({ problem: null });
  });

  it('does not wait for a TV that closed before its answer', async () => {
    await start();
    await tv(() => ({ result: 'failed' }));
    const silent = await tv();
    const started = party.startGame({
      players: ['Kasia'],
      collections: ['files'],
    });
    await until(() => silent.plays.some((play) => play !== null));
    const askedAt = Date.now();
    silent.close();
    await started;

    expect(Date.now() - askedAt).toBeLessThan(2_000);
    expect(spotifyPlays()).not.toEqual([]);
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
    { result: 'failed' },
    { tvId: 'made-up', result: 'failed' },
    { tvId: TV_ID, result: 'other' },
    { tvId: TV_ID, result: 'playing' },
    { tvId: TV_ID, result: 'playing', durationMs: -1 },
    { tvId: TV_ID, result: 'playing', durationMs: 1e12 },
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

  it('plays the file of the next Song after a new login, when Spotify could not be stopped without one', async () => {
    writeCollection((year) => `Band,Hidden ${year},${year},https://open.spotify.com/track/S${year},hidden-${year}.mp3`);
    await start();
    const { plays } = await tv(playing);
    await party.readyToStart({ players: ['Kasia'], collections: ['files'] });
    ['hidden-1970.mp3', 'hidden-1975.mp3', 'hidden-1980.mp3', 'hidden-1985.mp3', 'hidden-1990.mp3'].forEach((name) =>
      rmSync(path.join(dir, 'music', name)),
    );
    await party.send('/api/host/game/start');
    expect(spotifyPlays()).toHaveLength(1);
    [1970, 1975, 1980, 1985, 1990].forEach((year) => save(`hidden-${year}.mp3`));
    music.loseLogin();
    await party.endDeadline();
    await party.send('/api/host/game/next');
    expect((await party.tvView()).problem).toBe('source-not-stopped');
    expect(plays.at(-1) ?? null).toBeNull();

    await party.loginToSpotify();
    await until(() => !!plays.at(-1));

    expect((await party.tvView()).problem).toBeNull();
    expect(spotifyPlays()).toHaveLength(1);
  });

  it('plays the only file of a Song once when the login closed the one TV page and the TV comes back', async () => {
    writeCollection((year) =>
      year === 1980
        ? `Band,Hidden ${year},${year},https://open.spotify.com/track/S${year},`
        : `Band,Hidden ${year},${year},,hidden-${year}.mp3`,
    );
    await start();
    const beforeLogin = await tv(playing);
    await party.startGame({ players: ['Kasia'], collections: ['files'] });
    expect((await party.game()).table!.turn.card.sources).toEqual({ spotifyId: 'S1980' });
    const playsBeforeLogin = spotifyPlays();
    expect(playsBeforeLogin.at(-1)).toMatchObject({ trackUri: 'spotify:track:S1980', positionMs: 30_000 });
    music.loseLogin();
    await party.endDeadline();
    await party.send('/api/host/game/next');
    expect((await party.game()).table!.turn.problem).toBe('source-not-stopped');

    beforeLogin.close();
    await until(() => logged.some((line) => line.includes('TV left')));
    await party.loginToSpotify();
    await waitForProblem('no-screen');

    const [first, second] = [await tv(playing), await tv(playing)];
    await until(() => !!first.plays.at(-1) && !!second.plays.at(-1));
    await waitForProblem(null);
    await party.send('/api/host/game/pause');
    await until(() => [first, second].every(({ plays }) => plays.at(-1)?.isPaused === true));

    const playIds = [first, second].flatMap(({ plays }) => plays.flatMap((play) => (play ? [play.playId] : [])));
    expect(new Set(playIds).size).toBe(1);
    expect(spotifyPlays()).toEqual(playsBeforeLogin);
  });

  describe('without Spotify', () => {
    const NO_SPOTIFY = { music: null };
    const fileRow = (year: number): string => `Band,Hidden ${year},${year},,hidden-${year}.mp3`;
    const linkRow = (year: number): string => `Band,Hidden ${year},${year},https://open.spotify.com/track/S${year},`;

    const chooseCollections = async (...picked: string[]): Promise<boolean> => {
      const res = await party.send('/api/host/collections', { picked });

      return ((await res.json()) as CollectionPickStatus).isSpotifyNeeded;
    };

    const startStatus = async (): Promise<number> => (await party.send('/api/host/game/start')).status;
    const startError = async () => errorOf(await party.send('/api/host/game/start'));

    const turnCard = async () => (await party.game()).table!.turn.card;

    it('starts a game with only Song files before the login, with no Speaker', async () => {
      writeCollection(fileRow);
      await start();
      const { plays } = await tv(playing);
      await party.join('Kasia');

      expect(await chooseCollections('files')).toBe(false);
      expect(await startStatus()).toBe(204);
      expect(plays.at(-1)).toMatchObject({ volume: 25, isPaused: false, positionMs: 30_000 });
      expect(await party.tvView()).toMatchObject({ problem: null });
      expect(music.calls).toEqual([]);
    });

    it('needs the login, then the Speaker, when one Song that can be dealt has no file', async () => {
      writeCollection((year) => (year === 1980 ? linkRow(year) : fileRow(year)));
      await start();
      await tv(playing);
      await party.join('Kasia');

      expect(await chooseCollections('files')).toBe(true);
      expect(await startError()).toEqual({ status: 400, error: 'not-connected' });
      await party.loginToSpotify();
      expect(await startError()).toEqual({ status: 400, error: 'no-speaker' });

      expect((await party.send('/api/host/songs/switch', { songIds: ['S1980'], switchedOn: false })).ok).toBe(true);
      expect(await chooseCollections('files')).toBe(false);
      expect(await startStatus()).toBe(204);
    });

    it('takes the file of a Song from any Collection, and asks only about the picked ones', async () => {
      writeCollection(
        (year) => `Band,Hidden ${year},${year},https://open.spotify.com/track/S${year},hidden-${year}.mp3`,
      );
      const header = 'artist,title,year,spotify,file';
      writeFileSync(path.join(dir, 'same.csv'), [header, ...[1970, 1975, 1980].map(linkRow)].join('\n'));
      writeFileSync(path.join(dir, 'links.csv'), [header, linkRow(2001)].join('\n'));
      await start();

      expect([
        await chooseCollections('same'),
        await chooseCollections('same', 'links'),
        await chooseCollections('files'),
      ]).toEqual([false, true, false]);
    });

    it('says that files can play only while a picked Song has a file', async () => {
      writeFileSync(path.join(dir, 'links.csv'), ['artist,title,year,spotify', 'Band,Hidden,2001,S2001'].join('\n'));
      await start();
      const canPlaySongFiles = async () =>
        ((await (await fetch(`${party.url}/api/host/music`)).json()) as MusicStatus).canPlaySongFiles;

      await chooseCollections('files');
      expect(await canPlaySongFiles()).toBe(true);
      await chooseCollections('links');
      expect(await canPlaySongFiles()).toBe(false);
    });

    it('needs Spotify for every Song when the app has no folder of Song files', async () => {
      await start({ musicDir: undefined });

      expect(await chooseCollections('files')).toBe(true);
    });

    it('swaps a Song whose file is missing for the next Card, also when it has a link', async () => {
      await start(NO_SPOTIFY);
      await tv(playing);
      const kasia = await party.join('Kasia');
      await chooseCollections('files');
      expect(await startStatus()).toBe(204);
      const [missing, next] = (await party.game()).table!.deck;
      rmSync(path.join(dir, 'music', missing.sources.file!));

      expect((await party.send('/api/player/skip', {}, kasia)).status).toBe(204);
      expect((await turnCard()).songId).toBe(next.songId);
      expect(await party.tvView()).toMatchObject({ problem: null, songDurationMs: 200_000 });
    });

    it('asks Spotify for no data and no cover', async () => {
      writeCollection((year) => {
        const title = year === 1980 ? '' : `Hidden ${year}`;

        return `Band,${title},${year},https://open.spotify.com/track/S${year},hidden-${year}.mp3`;
      });
      const covers = jest.fn(async () => 'https://i.scdn.co/image/test-cover');
      await start({ ...NO_SPOTIFY, covers });
      await tv(playing);
      await party.join('Kasia');
      await chooseCollections('files');
      expect(await startStatus()).toBe(204);
      const { players, table } = await party.game();
      const dealt = [...players[0].timeline, table!.turn.card, ...table!.deck].map(({ songId }) => songId);
      expect([dealt.sort(), table!.upcoming]).toEqual([['S1970', 'S1975', 'S1985', 'S1990'], []]);

      await party.endDeadline();
      expect((await party.tvView()).table!.turn).toMatchObject({ step: 'revealed', reveal: { cover: null } });
      expect(covers).not.toHaveBeenCalled();
    });

    it('starts before the login also when a Song has no data in its file', async () => {
      writeCollection(
        (year) =>
          `Band,${year < 1980 ? '' : 'Hidden'},${year},https://open.spotify.com/track/S${year},hidden-${year}.mp3`,
      );

      music.track = async () => {
        throw new MusicError('not-connected');
      };

      await start();
      await tv(playing);
      await party.join('Kasia');
      await chooseCollections('files');

      expect(await startStatus()).toBe(204);
      expect((await party.game()).table!.upcoming).toEqual([]);
    });

    it.each([
      ['asks for the login before the login', () => ({ music }), 'not-connected'],
      ['says that the Deck is too small with no Spotify keys', () => NO_SPOTIFY, 'deck-empty'],
    ])('%s when no Song has its data in its file', async (_what, options, error) => {
      writeCollection((year) => `,,,https://open.spotify.com/track/S${year},hidden-${year}.mp3`);

      music.track = async (spotifyId) => {
        if (!(await music.connected())) {
          throw new MusicError('not-connected');
        }

        return fakeTrack(spotifyId);
      };

      await start(options());
      await tv(playing);
      await party.join('Kasia');

      expect(await chooseCollections('files')).toBe(false);
      expect(await startError()).toEqual({ status: 400, error });

      if (error === 'not-connected') {
        await party.loginToSpotify();
        expect(await startStatus()).toBe(204);
      }
    });

    it.each([
      ['with no Spotify keys', () => NO_SPOTIFY],
      ['before the login', () => ({ music })],
    ])('keeps the Card and says that no TV is open, also at the Reveal, %s', async (_when, options) => {
      writeCollection(fileRow);
      await start(options());
      await party.join('Kasia');
      await chooseCollections('files');
      expect(await startStatus()).toBe(204);
      const { songId } = await turnCard();
      expect((await party.game()).table!.turn.problem).toBe('no-screen');

      await party.endDeadline();
      expect((await party.game()).table!.turn).toMatchObject({
        step: 'revealed',
        problem: 'no-screen',
        card: { songId },
      });
    });

    it.each([
      ['with no Spotify keys', () => NO_SPOTIFY],
      ['before the login', () => ({ music })],
    ])('plays the Background music from a file with no Speaker, %s', async (_when, options) => {
      await start(options());
      const { plays } = await tv(playing);
      await until(() => !!plays.at(-1));

      expect(plays.at(-1)).toMatchObject({ volume: 25, positionMs: 0 });
      expect((await party.send('/api/host/music/quiet-volume', { percent: 30 })).status).toBe(200);
      await until(() => plays.at(-1)?.volume === 30);
      expect(logged.filter((line) => /music source|failed/.test(line))).toEqual([]);
    });

    it('answers the Spotify routes when the server has no keys', async () => {
      await start(NO_SPOTIFY);
      const get = (route: string) => fetch(`${party.url}${route}`, { redirect: 'manual' });

      expect(await (await get('/api/host/music')).json()).toEqual({
        connected: false,
        canPlaySongFiles: true,
        speaker: null,
        revealVolume: 50,
        quietVolume: 25,
        devices: [],
        problem: null,
      });
      expect((await get('/api/host/spotify/login')).headers.get('location')).toBe('/admin?spotify=no-keys');
      expect((await get('/api/spotify/callback?code=x&state=y')).headers.get('location')).toBe('/admin?spotify=failed');
      const chosen = await party.send('/api/host/music/speaker', { deviceId: SALON });
      expect(await errorOf(chosen)).toEqual({ status: 409, error: 'not-connected' });
      expect(await errorOf(await party.send('/api/host/music/test'))).toEqual({
        status: 409,
        error: 'song-unavailable',
      });
    });
  });
});
