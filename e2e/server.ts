import { randomUUID } from 'crypto';
import express, { type Express } from 'express';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import type { ServerResponse } from 'http';
import { constants } from 'http2';
import { tmpdir } from 'os';
import path from 'path';

import { createApp } from '../src/server/app';
import { KvStore } from '../src/server/core';
import type { ClockTimer } from '../src/server/game/clockTimer';
import { createGameDocument } from '../src/server/game/gameStore';
import { createFakeMusic, type FakeMusic } from '../src/server/music/fakeMusic';
import { readCover, readTags } from '../src/server/music/readTags';
import { createFakeAiYears } from '../src/server/testing/fakeAiYears';
import { createFakeMusicBrainz } from '../src/server/testing/fakeMusicBrainz';
import { TENANT_COOKIE } from './constants';
import { seededRandom } from './seed';

const HOST = '127.0.0.1';
const ROOT_DIR = path.resolve(__dirname, '../build');
const COLLECTION_DIRS: Record<string, string> = {
  fixtures: path.resolve(__dirname, '../src/server/collections/fixtures'),
  'link-only': path.resolve(__dirname, 'collections/link-only'),
  'song-files': path.resolve(__dirname, 'collections/song-files'),
  'song-file-tags': path.resolve(__dirname, 'collections/song-file-tags'),
  'song-files-missing': path.resolve(__dirname, 'collections/song-files'),
  sample: path.resolve(__dirname, '..', 'decks/sample'),
};
const MUSICBRAINZ_DELAY_MS = 100;
const MUSICBRAINZ_KOMBI_YEAR = 1990;
const MUSICBRAINZ_CALUJ_YEAR = 1988;
const AI_CALUJ_YEAR = 1985;
const KEEP_ALIVE_MS = 120_000;
const OPEN_CLOCK_MS = 600_000;
const SONG_FILE_S = 60;
const TAGGED_FILES = 4;
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

type Tenant = {
  app: Express;
  store: KvStore;
  streams: Set<ServerResponse>;
  window: { ms: number };
  clock: { offset: number };
  clockTimer: ClockTimer;
  releaseSongs: () => void;
  music: FakeMusic;
  collectionsDir: string;
  musicDir: string;
};

const riffChunk = (id: string, content: Buffer): Buffer => {
  const head = Buffer.alloc(8);
  head.write(id, 0);
  head.writeUInt32LE(content.length, 4);

  return Buffer.concat([head, content, Buffer.alloc(content.length % 2)]);
};

const id3Frame = (id: string, content: Buffer): Buffer => {
  const head = Buffer.alloc(10);
  head.write(id, 0);
  head.writeUInt32BE(content.length, 4);

  return Buffer.concat([head, content]);
};

const textFrame = (id: string, text: string): Buffer => id3Frame(id, Buffer.from(`\0${text}`, 'latin1'));

/** `\x03` is the front cover. */
const coverFrame = (png: Buffer): Buffer =>
  id3Frame('APIC', Buffer.concat([Buffer.from('\0image/png\0\x03\0', 'latin1'), png]));

/** ID3 writes the size of a tag with 7 bits in each byte. */
const id3Size = (size: number): Buffer => Buffer.from([21, 14, 7, 0].map((shift) => (size >> shift) & 0x7f));

/** An ID3v2.3 tag with a cover: here the library can cut an artist at each `/`. */
const wavTags = ({ title, artist, year }: { title: string; artist: string; year: number }): Buffer => {
  const frames = Buffer.concat([
    textFrame('TIT2', title),
    textFrame('TPE1', artist),
    textFrame('TYER', String(year)),
    coverFrame(PIXEL),
  ]);

  return riffChunk('ID3 ', Buffer.concat([Buffer.from('ID3\x03\0\0', 'latin1'), id3Size(frames.length), frames]));
};

/** A WAV file with one byte per sample: 128 is silence. `tags` go after the sound. */
const silentWav = (seconds: number, tags: Buffer = Buffer.alloc(0)): Buffer => {
  const sampleRate = 8_000;
  const samples = Buffer.alloc(seconds * sampleRate, 128);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + samples.length + tags.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.length, 40);

  return Buffer.concat([header, samples, tags]);
};

const createMusicDir = (collections: string): string => {
  const dir = mkdtempSync(path.join(tmpdir(), 'e2e-music-'));

  mkdirSync(path.join(dir, 'made-up'));

  if (collections === 'song-files') {
    writeFileSync(path.join(dir, 'made-up/silence.wav'), silentWav(SONG_FILE_S));
  }

  if (collections === 'song-file-tags') {
    for (let index = 1; index <= TAGGED_FILES; index += 1) {
      const tags = wavTags({ title: `Tagged Song ${index}`, artist: `Tagged/Band ${index}`, year: 1970 + index });
      writeFileSync(path.join(dir, `made-up/tagged-${index}.wav`), silentWav(SONG_FILE_S, tags));
    }

    writeFileSync(path.join(dir, 'made-up/broken.wav'), 'not a music file');
  }

  return dir;
};

const copyOfCollections = (source: string): string => {
  const dir = mkdtempSync(path.join(tmpdir(), 'e2e-collections-'));
  cpSync(source, dir, { recursive: true });

  return dir;
};

const coverUrl = (spotifyId: string): string => `/__e2e/cover/${spotifyId}.jpg`;

type TenantOptions = {
  stealMs?: number;
  seed?: number;
  covers?: boolean;
  collections?: string;
  clockMs?: number;
  awayAfterMs?: number;
  aiLimit?: number;
};

const createTenant = ({
  stealMs = 0,
  seed = 0,
  covers = false,
  collections = 'fixtures',
  clockMs = OPEN_CLOCK_MS,
  awayAfterMs,
  aiLimit = 0,
}: TenantOptions = {}): Tenant => {
  const linkOnly = collections === 'link-only';
  const store = new KvStore(':memory:');
  let releaseSongs = (): void => undefined;
  const songsReleased = new Promise<void>((resolve) => {
    releaseSongs = resolve;
  });
  const window = { ms: stealMs };
  const clock = { offset: 0 };
  const got: { clockTimer?: ClockTimer } = {};
  const music = createFakeMusic({ trackGate: linkOnly ? () => songsReleased : undefined });
  const collectionsDir = copyOfCollections(COLLECTION_DIRS[collections] ?? COLLECTION_DIRS.fixtures);
  const musicDir = createMusicDir(collections);
  const app = createApp({
    store,
    rootDir: ROOT_DIR,
    collectionsDir,
    musicDir,
    readTags,
    readCover,
    music,
    stealMs: () => window.ms,
    clockMs,
    awayAfterMs,
    now: () => new Date(Date.now() + clock.offset),
    onClockTimer: (armed) => {
      got.clockTimer = armed;
    },
    random: seed ? seededRandom(seed) : undefined,
    covers: covers ? async (spotifyId) => coverUrl(spotifyId) : undefined,
    musicBrainz: createFakeMusicBrainz(
      {
        'Słodkiego miłego życia|Kombi': [
          { title: 'Słodkiego miłego życia', artist: 'Kombi', score: 100, year: MUSICBRAINZ_KOMBI_YEAR },
        ],
        'Całuj mnie|Kombi': [{ title: 'Całuj mnie', artist: 'Kombi', score: 100, year: MUSICBRAINZ_CALUJ_YEAR }],
        'Autobiografia|Perfect': [{ title: 'Autobiografia', artist: 'Perfect', score: 100, year: 1982 }],
      },
      MUSICBRAINZ_DELAY_MS,
    ),
    yearAi: aiLimit
      ? {
          client: createFakeAiYears({ 'Całuj mnie|Kombi': AI_CALUJ_YEAR }),
          limit: aiLimit,
        }
      : undefined,
  });

  if (!got.clockTimer) {
    throw new Error('createApp did not give the clock timer');
  }

  return {
    app,
    store,
    streams: new Set(),
    window,
    clock,
    clockTimer: got.clockTimer,
    releaseSongs,
    music,
    collectionsDir,
    musicDir,
  };
};

const tenantOf = (cookie: string | undefined): string | undefined =>
  cookie?.match(new RegExp(`(?:^|;\\s*)${TENANT_COOKIE}=([\\w-]+)`))?.[1];

const main = (): void => {
  const port = Number(process.env.E2E_PORT);

  if (!Number.isInteger(port)) {
    throw new Error('E2E_PORT is not set');
  }

  const tenants = new Map<string, Tenant>();
  const files = createTenant();

  const server = express();
  server.post('/__e2e/tenants', (req, res) => {
    const id = randomUUID();
    tenants.set(
      id,
      createTenant({
        stealMs: Number(req.query.stealMs) || undefined,
        seed: Number(req.query.seed) || undefined,
        covers: req.query.covers === '1',
        collections: String(req.query.collections),
        clockMs: Number(req.query.clockMs) || undefined,
        awayAfterMs: Number(req.query.awayMs) || undefined,
        aiLimit: Number(req.query.aiLimit) || undefined,
      }),
    );
    res.json({ id });
  });
  server.delete('/__e2e/tenants/:id', (req, res) => {
    const tenant = tenants.get(req.params.id);
    tenants.delete(req.params.id);
    tenant?.store.close();

    if (tenant) {
      rmSync(tenant.collectionsDir, { recursive: true, force: true });
      rmSync(tenant.musicDir, { recursive: true, force: true });
    }

    res.status(tenant ? constants.HTTP_STATUS_NO_CONTENT : constants.HTTP_STATUS_NOT_FOUND).end();
  });
  server.post('/__e2e/streams/drop', (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');

    if (!tenant) {
      return void res.sendStatus(constants.HTTP_STATUS_NOT_FOUND);
    }

    tenant.streams.forEach((stream) => stream.socket?.destroy());
    tenant.streams.clear();
    res.sendStatus(204);
  });
  server.post('/__e2e/songs/release', (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');

    if (!tenant) {
      return void res.sendStatus(constants.HTTP_STATUS_NOT_FOUND);
    }

    tenant.releaseSongs();
    res.sendStatus(204);
  });
  server.post('/__e2e/steal-ms', (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');

    if (!tenant) {
      return void res.sendStatus(constants.HTTP_STATUS_NOT_FOUND);
    }

    tenant.window.ms = Number(req.query.ms) || 0;
    res.sendStatus(204);
  });
  server.post('/__e2e/steal/end', async (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');

    if (!tenant) {
      return void res.sendStatus(constants.HTTP_STATUS_NOT_FOUND);
    }

    const turn = (await createGameDocument(tenant.store).get()).table?.turn;

    const endsAt = turn?.step === 'stealing' ? turn.stealWindow?.endsAt : null;

    if (endsAt == null) {
      return void res.status(constants.HTTP_STATUS_CONFLICT).end();
    }

    tenant.clock.offset += Math.max(0, endsAt - (Date.now() + tenant.clock.offset));
    await tenant.clockTimer.sync();
    res.sendStatus(204);
  });
  server.post('/__e2e/clock/end', async (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');

    if (!tenant) {
      return void res.sendStatus(constants.HTTP_STATUS_NOT_FOUND);
    }

    const endsAt = (await createGameDocument(tenant.store).get()).table?.turn.clock?.endsAt;

    if (endsAt == null) {
      return void res.status(constants.HTTP_STATUS_CONFLICT).end();
    }

    tenant.clock.offset += Math.max(0, endsAt - (Date.now() + tenant.clock.offset));
    await tenant.clockTimer.sync();
    res.sendStatus(204);
  });
  server.get('/__e2e/turn-card', async (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');

    if (!tenant) {
      return void res.sendStatus(constants.HTTP_STATUS_NOT_FOUND);
    }

    const state = await createGameDocument(tenant.store).get();
    const { title, artist, year, songId } = state.table?.turn.card ?? {};
    const byId = new Map(state.players.map((player) => [player.id, player.name]));
    res.json({
      title,
      artist,
      year,
      songId,
      cover: songId && coverUrl(songId),
      order: state.table?.order.map((id) => byId.get(id)),
      timelines: state.players.flatMap((player) => player.timeline),
      clock: state.table?.turn.clock ?? null,
    });
  });
  server.post('/__e2e/spotify/lose-login', (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');

    if (!tenant) {
      return void res.sendStatus(constants.HTTP_STATUS_NOT_FOUND);
    }

    tenant.music.loseLogin();
    res.sendStatus(204);
  });
  server.get('/__e2e/speaker-calls', (req, res) => {
    const tenant = tenants.get(tenantOf(req.headers.cookie) ?? '');

    if (!tenant) {
      return void res.sendStatus(constants.HTTP_STATUS_NOT_FOUND);
    }

    res.json(tenant.music.calls);
  });
  server.get('/__e2e/cover/:file', (_req, res) => void res.type('png').send(PIXEL));
  server.use((req, res, next) => {
    const id = tenantOf(req.headers.cookie);
    const sharedTenant = req.path.startsWith('/api/') ? undefined : files;
    const tenant = id ? tenants.get(id) : sharedTenant;

    if (!tenant) {
      return void res.status(constants.HTTP_STATUS_NOT_FOUND).json({ error: 'Unknown tenant' });
    }

    if (req.path.endsWith('/events')) {
      tenant.streams.add(res);
      res.on('close', () => tenant.streams.delete(res));
    }

    tenant.app(req, res, next);
  });
  const listener = server.listen(port, HOST, () => console.info(`[e2e] music-party on http://${HOST}:${port}/`));
  listener.keepAliveTimeout = KEEP_ALIVE_MS;
  listener.headersTimeout = KEEP_ALIVE_MS + 1000;
};

main();
