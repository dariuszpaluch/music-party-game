import type { Request, Response } from 'express';

import type { LobbyPlayerView, TvView } from '../../shared/game';
import type { SongFilePlay } from '../../shared/music';
import { newGame, type GameState, type Player } from '../game/state';
import { card, runningGame } from '../testing/gameFixtures';
import { createHub, type Hub, type Viewer } from './hub';

const fakeStream = () => {
  const sent: {
    status?: number;
    body?: unknown;
    written: string[];
    closed: () => void;
  } = {
    written: [],
    closed: () => undefined,
  };
  const req = {
    on: (_event: string, handler: () => void) => (sent.closed = handler),
  } as unknown as Request;
  const res = {
    writeHead: () => res,
    write: (chunk: string) => sent.written.push(chunk),
    end: () => undefined,
    status: (code: number) => {
      sent.status = code;

      return res;
    },
    json: (body: unknown) => {
      sent.body = body;
    },
  } as unknown as Response;

  return { req, res, sent };
};

const player = (id: string, phone = true): Player => ({
  id,
  name: id,
  color: '#33C0E4',
  avatar: 'avatar-1',
  playerKey: `key-${id}`,
  joinedAt: '2026-12-07T18:00:00.000Z',
  phone,
  tokens: 2,
  timeline: [],
  stats: { steals: 0, right: 0 },
});

const gameOf = (...players: Player[]): GameState => ({ ...newGame(), players });

const openStream = (hub: Hub, viewer: Viewer, state: GameState) => {
  const stream = fakeStream();
  hub.open(stream.req, stream.res, viewer, state);

  return stream;
};

const phoneOf = (playerId: string): Viewer => ({ kind: 'player', playerId });

const viewsOf = <View = TvView>({ sent }: ReturnType<typeof fakeStream>): View[] =>
  sent.written
    .filter((chunk) => chunk.startsWith('event: view\n'))
    .map((chunk) => JSON.parse(chunk.slice(chunk.indexOf('data: ') + 'data: '.length)) as View);

/** The Away players in the last view the TV got. */
const awayOn = (tv: ReturnType<typeof fakeStream>): string[] =>
  (viewsOf(tv).at(-1)?.players ?? []).filter(({ away }) => away).map(({ id }) => id);

const GAME = gameOf(player('ania'), player('bartek'));

describe('hub', () => {
  afterEach(() => jest.useRealTimers());

  it('sends a ping event every 5 s, with data, so that a browser gives it to the page', () => {
    jest.useFakeTimers();
    const hub = createHub();
    const tv = fakeStream();
    hub.open(tv.req, tv.res, { kind: 'tv' }, newGame());
    const before = tv.sent.written.length;

    jest.advanceTimersByTime(5_000);

    expect(tv.sent.written.slice(before)).toEqual(['event: ping\ndata: 1\n\n']);
    tv.sent.closed();
  });

  it('refuses a stream over the cap with 503 busy, and takes one again when a stream has closed', () => {
    const hub = createHub({ maxStreams: 1 });
    const first = fakeStream();
    const second = fakeStream();

    hub.open(first.req, first.res, { kind: 'tv' }, newGame());
    hub.open(second.req, second.res, { kind: 'tv' }, newGame());

    expect(first.sent.status).toBeUndefined();
    expect(second.sent).toMatchObject({
      status: 503,
      body: { error: 'busy' },
      written: [],
    });

    first.sent.closed();
    const third = fakeStream();
    hub.open(third.req, third.res, { kind: 'tv' }, newGame());
    expect(third.sent.status).toBeUndefined();
    expect(third.sent.written.length).toBeGreaterThan(0);
    third.sent.closed();
  });

  it('sends the Song file of now to a TV that opens and to every open TV when it changes, never to a phone', () => {
    let play: SongFilePlay | null = null;
    const hub = createHub({ songFile: () => play });
    const [first, second] = [openStream(hub, { kind: 'tv' }, GAME), openStream(hub, { kind: 'tv' }, GAME)];
    const phone = openStream(hub, phoneOf('ania'), GAME);
    play = { playId: 'made-up', positionMs: 30_000, volume: 25, isPaused: false, hasEnded: false };
    hub.showSongFile();
    const third = openStream(hub, { kind: 'tv' }, GAME);

    const songFilesOf = ({ sent }: ReturnType<typeof fakeStream>): string[] =>
      sent.written.filter((chunk) => chunk.startsWith('event: song-file\n'));
    const silence = 'event: song-file\ndata: null\n\n';
    const songs = hub.openTvs().map((tvId) => `event: song-file\ndata: ${JSON.stringify({ ...play, tvId })}\n\n`);
    expect([first, second, third, phone].map(songFilesOf)).toEqual([
      [silence, songs[0]],
      [silence, songs[1]],
      [songs[2]],
      [],
    ]);
    expect(new Set(songs).size).toBe(3);
    [first, second, third, phone].forEach(({ sent }) => sent.closed());
  });

  describe('Away players', () => {
    beforeEach(() => jest.useFakeTimers());

    it('marks a player on the TV a minute after the last stream of the phone closed, with no change of the game', () => {
      const hub = createHub();
      const tv = openStream(hub, { kind: 'tv' }, GAME);
      const ania = openStream(hub, phoneOf('ania'), GAME);
      openStream(hub, phoneOf('bartek'), GAME);

      ania.sent.closed();
      jest.advanceTimersByTime(59_999);
      expect(awayOn(tv)).toEqual([]);

      jest.advanceTimersByTime(1);
      expect(awayOn(tv)).toEqual(['ania']);
    });

    it('takes the mark off at once when the phone opens a stream again', () => {
      const hub = createHub();
      const tv = openStream(hub, { kind: 'tv' }, GAME);
      openStream(hub, phoneOf('bartek'), GAME);
      openStream(hub, phoneOf('ania'), GAME).sent.closed();
      jest.advanceTimersByTime(60_000);
      expect(awayOn(tv)).toEqual(['ania']);

      openStream(hub, phoneOf('ania'), GAME);

      expect(awayOn(tv)).toEqual([]);
    });

    it('makes no mark and sends the TV nothing when the phone comes back within the minute', () => {
      const hub = createHub();
      const tv = openStream(hub, { kind: 'tv' }, GAME);
      openStream(hub, phoneOf('bartek'), GAME);
      openStream(hub, phoneOf('ania'), GAME).sent.closed();
      jest.advanceTimersByTime(30_000);
      openStream(hub, phoneOf('ania'), GAME);
      const sentBefore = viewsOf(tv).length;

      jest.advanceTimersByTime(120_000);

      expect(awayOn(tv)).toEqual([]);
      expect(viewsOf(tv)).toHaveLength(sentBefore);
    });

    it('keeps a player with two streams until both have closed', () => {
      const hub = createHub();
      const tv = openStream(hub, { kind: 'tv' }, GAME);
      openStream(hub, phoneOf('bartek'), GAME);
      const first = openStream(hub, phoneOf('ania'), GAME);
      const second = openStream(hub, phoneOf('ania'), GAME);

      first.sent.closed();
      jest.advanceTimersByTime(60_000);
      expect(awayOn(tv)).toEqual([]);

      second.sent.closed();
      jest.advanceTimersByTime(60_000);
      expect(awayOn(tv)).toEqual(['ania']);
    });

    it('marks a player whose phone never opened a stream, a minute after the hub saw the player', () => {
      const hub = createHub();
      const tv = openStream(hub, { kind: 'tv' }, gameOf());

      hub.publish(GAME);
      expect(awayOn(tv)).toEqual([]);
      jest.advanceTimersByTime(60_000);

      expect(awayOn(tv)).toEqual(['ania', 'bartek']);
    });

    it('never marks a Phoneless player', () => {
      const hub = createHub();
      const tv = openStream(hub, { kind: 'tv' }, gameOf(player('celina', false)));

      jest.advanceTimersByTime(120_000);

      expect(
        viewsOf(tv)
          .at(-1)
          ?.players.map(({ id, away }) => [id, away]),
      ).toEqual([['celina', false]]);
    });

    it('forgets a player who left the game: the same phone is not Away at once in the next game', () => {
      const hub = createHub();
      const tv = openStream(hub, { kind: 'tv' }, GAME);
      jest.advanceTimersByTime(60_000);
      expect(awayOn(tv)).toEqual(['ania', 'bartek']);

      hub.publish(gameOf(player('bartek')));
      hub.publish(GAME);

      expect(awayOn(tv)).toEqual(['bartek']);
    });

    it('takes the time from the awayAfterMs option', () => {
      const hub = createHub({ awayAfterMs: 500 });
      const tv = openStream(hub, { kind: 'tv' }, GAME);

      jest.advanceTimersByTime(500);

      expect(awayOn(tv)).toEqual(['ania', 'bartek']);
    });
  });

  it('sends a new play of the song to the TV at once, with no change of the game, and nothing to the phones', () => {
    const hub = createHub();
    const game = runningGame(gameOf(player('ania')), [card(1, 1980), card(2, 1970)]);
    const tv = openStream(hub, { kind: 'tv' }, game);
    const phone = openStream(hub, phoneOf('ania'), game);

    hub.showNewSongPlay();
    hub.showNewSongPlay();

    const playIds = viewsOf(tv).map(({ songPlayId }) => songPlayId);
    expect(playIds).toEqual([null, expect.any(String), expect.any(String)]);
    expect(new Set(playIds).size).toBe(3);
    expect(viewsOf(phone)).toHaveLength(1);
    tv.sent.closed();
    phone.sent.closed();
  });

  it('gives every open TV a new version of only the host data that changed, also the Phone host, and nothing to another phone', () => {
    const hub = createHub();
    const game = {
      ...GAME,
      settings: { ...GAME.settings, phoneHost: 'bartek' },
    };
    const tvs = [openStream(hub, { kind: 'tv' }, game), openStream(hub, { kind: 'tv' }, game)];
    const phoneHost = openStream(hub, phoneOf('bartek'), game);
    const phone = openStream(hub, phoneOf('ania'), game);

    hub.showHostDataChange('music');

    const versionsOfScreens = [
      ...tvs.map((tv) => viewsOf(tv).map(({ hostDataVersions }) => hostDataVersions)),
      viewsOf<LobbyPlayerView>(phoneHost).map((view) => view.phoneHost!.hostDataVersions),
    ];
    versionsOfScreens.forEach(([before, after, ...rest]) => {
      expect(rest).toEqual([]);
      expect(after.music).not.toBe(before.music);
      expect(after.collections).toBe(before.collections);
    });
    expect(viewsOf(phone)).toHaveLength(1);
    [...tvs, phoneHost, phone].forEach(({ sent }) => sent.closed());
  });

  it('gives a TV that comes back new versions of all host data, so it reads what it missed', () => {
    const hub = createHub();
    const [before, after] = ['lost', 'back'].map(() => {
      const tv = openStream(hub, { kind: 'tv' }, GAME);
      tv.sent.closed();

      return viewsOf(tv)[0].hostDataVersions;
    });

    expect(after.music).not.toBe(before.music);
    expect(after.collections).not.toBe(before.collections);
  });

  it('says when a TV leaves and when the last one leaves, not when a phone leaves', () => {
    let tvLeft = 0;
    let lastTvLeft = 0;
    const hub = createHub({ onTvLeft: () => tvLeft++, onLastTvLeft: () => lastTvLeft++ });
    const firstTv = openStream(hub, { kind: 'tv' }, gameOf(player('ania')));
    const secondTv = openStream(hub, { kind: 'tv' }, gameOf(player('ania')));
    openStream(hub, phoneOf('ania'), gameOf(player('ania'))).sent.closed();

    firstTv.sent.closed();
    expect([tvLeft, lastTvLeft, hub.hasTv()]).toEqual([1, 0, true]);

    secondTv.sent.closed();
    expect([tvLeft, lastTvLeft, hub.hasTv()]).toEqual([2, 1, false]);
  });
});
