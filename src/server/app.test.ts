import { request } from 'http';

import { DEFAULT_SETTINGS, type TvView, type JoinLink, type PlayerView, type JoinedPlayer } from '../shared/game';
import { NAME } from './app';
import { KvStore } from './core';
import { errorOf, startTestParty, type TestParty } from './testing/testParty';

const PAGE_ASSETS = { js: '/public/assets/app-test.js', css: ['/public/assets/app-test.css'] };

type Stream = { next: () => Promise<unknown>; close: () => void };

describe('app', () => {
  let store: KvStore;
  let party: TestParty;
  const streams: Stream[] = [];

  const start = async (options: { publicUrl?: string; hostKey?: string } = {}): Promise<void> => {
    party = await startTestParty({ ...options, store, pageAssets: () => PAGE_ASSETS });
  };

  const stop = async (): Promise<void> => {
    streams.splice(0).forEach((stream) => stream.close());
    await party.stop();
  };

  beforeEach(async () => {
    store = new KvStore(':memory:');
    await start();
  });
  afterEach(async () => {
    await stop();
    store.close();
  });

  const get = (path: string, headers: Record<string, string> = {}) =>
    fetch(`${party.url}${path}`, { headers, redirect: 'manual' });
  const getWithHost = (path: string, host: string): Promise<{ status: number; body: string }> =>
    new Promise((resolve, reject) => {
      const req = request(`${party.url}${path}`, { headers: { Host: host } }, (res) => {
        let body = '';
        res.on('data', (chunk: Buffer) => (body += chunk.toString()));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      });
      req.on('error', reject);
      req.end();
    });
  const join = (name: string, avatar?: string) => party.send('/api/join', { name, avatar });

  const openStream = async (path: string, headers: Record<string, string> = {}): Promise<Stream> => {
    const abort = new AbortController();
    const res = await fetch(`${party.url}${path}`, { headers, signal: abort.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const next = async (): Promise<unknown> => {
      for (;;) {
        const match = buffer.match(/event: view\ndata: (.*)\n\n/);

        if (match?.index !== undefined) {
          buffer = buffer.slice(match.index + match[0].length);

          return JSON.parse(match[1]);
        }

        const { value, done } = await reader.read();

        if (done) {
          throw new Error('stream ended');
        }

        buffer += decoder.decode(value, { stream: true });
      }
    };

    const stream = { next, close: () => abort.abort() };
    streams.push(stream);

    return stream;
  };

  it('answers /healthz and renders the page shell for the phone', async () => {
    expect(await (await get('/healthz')).json()).toMatchObject({ status: 'ok', app: NAME });
    const page = await get('/');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(PAGE_ASSETS.js);
  });

  describe('TV', () => {
    it('serves the TV page at /admin to anyone, without a key', async () => {
      const page = await get('/admin');

      expect(page.status).toBe(200);
      expect(await page.text()).toContain(PAGE_ASSETS.js);
    });

    it('gives the host the join link and its QR code, from the request origin by default', async () => {
      const link = (await (await get('/api/host/join')).json()) as JoinLink;

      expect(link.url).toBe(`${party.url}/`);
      expect(link.qrSvg).toMatch(/^<svg/);
    });

    it('takes the join link from MUSIC_PARTY_PUBLIC_URL when it is set', async () => {
      await stop();
      await start({ publicUrl: 'https://music-party.home.example' });

      const link = (await (await get('/api/host/join')).json()) as JoinLink;

      expect(link.url).toBe('https://music-party.home.example/');
    });
  });

  describe('request guards', () => {
    it('refuses a Host header that is not an IP, localhost or the public URL host (DNS rebinding)', async () => {
      const res = await getWithHost('/api/avatars', 'evil.example.com');

      expect([res.status, JSON.parse(res.body)]).toEqual([403, { error: 'forbidden-host' }]);
    });

    it('keeps the Spotify login working: the loopback address and the public URL host pass', async () => {
      expect((await getWithHost('/api/avatars', 'localhost:3007')).status).toBe(200);
      expect((await getWithHost('/api/avatars', '[::1]:3007')).status).toBe(200);
      expect((await getWithHost('/api/avatars', 'music-party.home.example')).status).toBe(403);
      await stop();
      await start({ publicUrl: 'https://music-party.home.example' });
      expect((await getWithHost('/api/avatars', 'music-party.home.example')).status).toBe(200);
    });

    it('refuses a foreign Origin with 403, also on a stream, and accepts the same one', async () => {
      const foreign = await get('/api/avatars', {
        Origin: 'http://evil.example.com',
      });
      expect([foreign.status, await foreign.json()]).toEqual([403, { error: 'forbidden-origin' }]);
      expect((await get('/api/host/events', { Origin: 'http://evil.example.com' })).status).toBe(403);
      expect((await get('/api/avatars', { Origin: party.url })).status).toBe(200);
    });

    it('wants Content-Type: application/json on a POST (415)', async () => {
      const res = await fetch(`${party.url}/api/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ name: 'Tomek' }),
      });

      expect([res.status, await res.json()]).toEqual([415, { error: 'unsupported-media-type' }]);
    });
  });

  describe('host key', () => {
    const KEY = 'party-key';
    const sendKey = (key: string) => party.send('/api/host-key', { key });

    it('leaves the host API open when no key is set', async () => {
      expect((await get('/api/host/session')).status).toBe(204);
      expect((await get('/admin')).status).toBe(200);
    });

    describe('with HOST_KEY', () => {
      beforeEach(async () => {
        await stop();
        await start({ hostKey: KEY });
      });

      it('answers 401 on every host route and on /admin (the page still loads) without the key', async () => {
        for (const path of ['/api/host/session', '/api/host/events', '/api/host/join', '/api/host/collections']) {
          expect([path, (await get(path)).status]).toEqual([path, 401]);
        }

        const page = await get('/admin');
        expect(page.status).toBe(401);
        expect(await page.text()).toContain(PAGE_ASSETS.js);
        expect((await get('/')).status).toBe(200);
        expect((await join('Tomek')).status).toBe(200);
      });

      it('refuses a wrong key and sets no cookie', async () => {
        const res = await sendKey('nope');

        expect([res.status, await res.json()]).toEqual([401, { error: 'wrong-key' }]);
        expect(res.headers.get('set-cookie')).toBeNull();
      });

      it('sets an HttpOnly, SameSite=Strict cookie for the right key, and the cookie opens the host routes', async () => {
        const res = await sendKey(KEY);
        const cookie = res.headers.get('set-cookie') ?? '';

        expect(res.status).toBe(204);
        expect(cookie).toMatch(/HttpOnly/i);
        expect(cookie).toMatch(/SameSite=Strict/i);
        expect(cookie).toMatch(/Path=\//);
        const pair = cookie.split(';')[0];
        expect((await get('/api/host/session', { Cookie: pair })).status).toBe(204);
        expect((await get('/admin', { Cookie: pair })).status).toBe(200);
        expect((await get('/api/host/session', { Cookie: 'mp_host_key=wrong' })).status).toBe(401);
      });

      it('opens only the actions of the Host sheet to a Player key, and only for the Phone host', async () => {
        const kasia = await party.join('Kasia');
        const postAs = (path: string) => party.send(path, { accepted: true, turnId: 'any' }, kasia);

        expect(await errorOf(await postAs('/api/host/game/verdict'))).toEqual({ status: 401, error: 'host-key' });
        expect(await errorOf(await postAs('/api/player/phone-host/game/verdict'))).toEqual({
          status: 400,
          error: 'not-phone-host',
        });
        expect(await errorOf(await postAs('/api/player/phone-host/game/next'))).toEqual({
          status: 400,
          error: 'not-phone-host',
        });

        for (const hostOnly of [
          '/game/start-intro',
          '/game/stop-intro',
          '/game/start',
          '/game/seek',
          '/game/replay-song',
          '/game/retry',
          '/game/stop-auto-advance',
          '/game/host-play/trade',
          '/songs/switch',
          '/songs/switched-off-count',
          '/years/check',
          '/music/test',
          '/spotify/login',
          '/session',
        ]) {
          expect({ hostOnly, ...(await errorOf(await postAs(`/api/player/phone-host${hostOnly}`))) }).toEqual({
            hostOnly,
            status: 404,
            error: 'not-found',
          });
        }
      });

      it('stops a brute-force search for the key: the tries per minute are capped', async () => {
        const statuses: number[] = [];

        for (let i = 0; i < 12; i++) {
          statuses.push((await sendKey('nope')).status);
        }

        expect(statuses.slice(-2)).toEqual([429, 429]);
      });
    });
  });

  describe('join', () => {
    it('adds a player and gives the phone its view by Player key', async () => {
      const joinedPlayer = await party.join(' Tomek ');

      const res = await get('/api/player/view', { 'X-Player-Key': joinedPlayer.playerKey });
      expect(res.status).toBe(200);
      const view = (await res.json()) as PlayerView;
      expect(view.me).toEqual({
        id: joinedPlayer.playerId,
        name: 'Tomek',
        color: '#33C0E4',
        avatar: 'avatar-1',
        phone: true,
        tokens: 2,
        timeline: [],
        stats: { steals: 0, right: 0 },
        canSkipSong: false,
        canTrade: false,
        canSteal: false,
      });
      expect(view.players).toHaveLength(1);
      expect(JSON.stringify(view)).not.toContain(joinedPlayer.playerKey);
    });

    it.each([
      ['', 'name-empty'],
      ['Abcdefghijk', 'name-too-long'],
      ['tomek', 'name-capital'],
    ])('refuses the name %j with %s', async (name, error) => {
      const res = await join(name);

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error });
    });

    it('refuses a name that is taken, ignoring case and Polish letters', async () => {
      await party.join('Łukasz');

      const res = await join('LUKASZ');
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'name-taken' });
    });

    it('adds a player with the picked avatar, refuses a taken or unknown one and lists the taken ones', async () => {
      const joinedPlayer = (await (await join('Tomek', 'avatar-12')).json()) as JoinedPlayer;
      const view = (await (
        await get('/api/player/view', { 'X-Player-Key': joinedPlayer.playerKey })
      ).json()) as PlayerView;
      expect(view.me.avatar).toBe('avatar-12');

      const taken = await join('Ola', 'avatar-12');
      expect([taken.status, await taken.json()]).toEqual([400, { error: 'avatar-taken' }]);
      const unknown = await join('Ola', 'nope');
      expect([unknown.status, await unknown.json()]).toEqual([400, { error: 'avatar-unknown' }]);
      expect(await (await get('/api/avatars')).json()).toEqual({
        taken: ['avatar-12'],
      });
    });

    it('keeps the avatar after a server restart', async () => {
      const joinedPlayer = (await (await join('Tomek', 'avatar-9')).json()) as JoinedPlayer;
      await stop();
      await start();

      const view = (await (
        await get('/api/player/view', { 'X-Player-Key': joinedPlayer.playerKey })
      ).json()) as PlayerView;
      expect(view.me.avatar).toBe('avatar-9');
    });

    it('answers 404 for an unknown Player key, so the phone shows the join form', async () => {
      expect((await get('/api/player/view', { 'X-Player-Token': 'nope' })).status).toBe(404);
      expect((await get('/api/player/view')).status).toBe(404);
      expect((await get('/api/player/events', { Cookie: 'mp_player_key=nope' })).status).toBe(404);
      expect((await get('/api/player/events')).status).toBe(404);
    });

    it('sets the Player key cookie and clears the cookie of the old name', async () => {
      const { playerKey } = await party.join('Tomek');

      const res = await fetch(`${party.url}/api/player/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Player-Key': playerKey },
      });

      expect(res.status).toBe(204);
      const cookies = res.headers.getSetCookie();
      expect(cookies).toEqual([
        expect.stringMatching(/^mp_player_key=[^;]+;.*HttpOnly.*SameSite=Strict/i),
        expect.stringMatching(/^mp_seat=;.*Expires=Thu, 01 Jan 1970/i),
      ]);
    });

    it('gives an old phone its Player back with the old header and cookie names', async () => {
      const { playerId, playerKey } = await party.join('Tomek');

      const view = (await (await get('/api/player/view', { 'X-Player-Token': playerKey })).json()) as PlayerView;
      expect(view.me.id).toBe(playerId);
      const phone = await openStream('/api/player/events', { Cookie: `mp_seat=${playerKey}` });
      expect(((await phone.next()) as PlayerView).me.id).toBe(playerId);
    });
  });

  describe('live views and reconnect', () => {
    it('pushes a fresh view to the TV and the phones when a player joins', async () => {
      const tv = await openStream('/api/host/events');
      expect(await tv.next()).toEqual({
        phase: 'lobby',
        players: [],
        table: null,
        turnId: null,
        problem: null,
        songDurationMs: null,
        songPlayId: null,
        hostDataVersions: {
          collections: expect.any(String),
          music: expect.any(String),
        },
        revealedSpotifyId: null,
        target: 10,
        settings: DEFAULT_SETTINGS,
        standings: null,
        undo: null,
        next: null,
        canOmitSong: false,
        introId: null,
      });
      const kasia = await party.join('Kasia');
      expect(((await tv.next()) as TvView).players.map((p) => p.name)).toEqual(['Kasia']);
      const phone = await openStream('/api/player/events', {
        Cookie: `mp_player_key=${kasia.playerKey}`,
      });
      expect(((await phone.next()) as PlayerView).me.name).toBe('Kasia');

      await party.join('Ola');

      expect(((await tv.next()) as TvView).players.map((p) => p.name)).toEqual(['Kasia', 'Ola']);
      const phoneView = (await phone.next()) as PlayerView;
      expect(phoneView.me.name).toBe('Kasia');
      expect(phoneView.players.map((p) => p.name)).toEqual(['Kasia', 'Ola']);
    });

    it('keeps the lobby and the players after a server restart', async () => {
      const joinedPlayer = await party.join('Kasia');
      await stop();
      await start();

      const view = (await (
        await get('/api/player/view', { 'X-Player-Key': joinedPlayer.playerKey })
      ).json()) as PlayerView;
      expect(view.me).toMatchObject({ id: joinedPlayer.playerId, name: 'Kasia' });
      const tv = await openStream('/api/host/events');
      expect(((await tv.next()) as TvView).players.map((p) => p.name)).toEqual(['Kasia']);
    });

    it('starts with an empty lobby when the saved game does not fit, and a phone of the lost game joins again', async () => {
      const { playerKey } = await party.join('Kasia');
      await stop();
      await store.put('game', { players: [{ name: 'Kasia', token: playerKey }] });
      const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      await start();

      const tv = await openStream('/api/host/events');
      expect(await tv.next()).toMatchObject({ phase: 'lobby', players: [], settings: DEFAULT_SETTINGS });
      const session = await fetch(`${party.url}/api/player/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Player-Key': playerKey },
      });
      expect(session.status).toBe(404);
      await party.join('Kasia');
      expect(((await tv.next()) as TvView).players.map((player) => player.name)).toEqual(['Kasia']);
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('The saved game does not fit'));
      logged.mockRestore();
    });
  });
  describe('manifest', () => {
    it('lists the maskable icon and every listed icon is served', async () => {
      const manifest = (await (await get('/manifest.json')).json()) as {
        icons: { src: string; sizes: string; purpose: string }[];
      };
      expect(manifest.icons).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            src: '/public/icons/icon-maskable-512.png',
            sizes: '512x512',
            purpose: 'maskable',
          }),
        ]),
      );

      for (const icon of manifest.icons) {
        expect((await get(icon.src)).status).toBe(200);
      }
    });
  });
});
