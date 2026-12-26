import type { JoinedPlayer } from '../../shared/game';
import { KvStore } from '../core';
import { createFakeMusic, type FakeMusic } from '../music/fakeMusic';
import { MusicError } from '../music/musicPlayer';
import { card, lobby, runningGame, startedGame, withPlayer } from '../testing/gameFixtures';
import { LINK_ONLY_GUESTS, LINK_ONLY_IDS, startLinkOnlyApp } from '../testing/linkOnlyApp';
import { errorOf, nextEventLoopTurn, type TestParty } from '../testing/testParty';
import { createGameDocument } from './gameStore';
import { setPaused } from './hostActions';
import { playMove } from './move';
import { withClockOverride } from './settings';
import type { Card, GameState, PlayingGame } from './state';
import { playingGame } from './table';

const NOW = Date.parse('2026-12-23T20:00:00Z');
const NEXT_CARD_ID = LINK_ONLY_IDS[0];
const ACTIVE = 'p2';
const OTHER = 'p3';
const TOKENS_FOR_TRADE = 5;

const dealt = runningGame(lobby('Kasia', 'Ola', 'Tomek'), [card(1, 1977), card(2, 1983), card(3, 1992), card(4, 2018)]);
const placing: PlayingGame = { ...dealt, table: { ...dealt.table, upcoming: LINK_ONLY_IDS.slice(0, 2) } };
const confirmed = playingGame(playMove(placing, { kind: 'confirm', by: 'player', playerId: ACTIVE, position: 0 }, NOW));
const answer = { title: '', artist: '', mode: 'voice' } as const;
const revealed = playingGame(
  withClockOverride({ stealMs: 0 }, () =>
    playMove(confirmed, { kind: 'answer', by: 'player', playerId: ACTIVE, position: 0, answer }, NOW),
  ),
);
const turnId = placing.table.turn.id;

type Request = (party: TestParty) => Promise<Response>;
const byHost =
  (address: string, body: object = {}): Request =>
  (party) =>
    party.send(`/api/host${address}`, body);
const byPhone =
  (playerId: string, address: string, body: object = {}): Request =>
  (party) =>
    party.send(`/api/player${address}`, body, { playerKey: playerId.replace('p', 't') });
const removal =
  (playerId: string): Request =>
  (party) =>
    party.remove(`/api/host/players/${playerId}`);

describe('a change while the Deck is empty and its next Card still loads', () => {
  let store: KvStore;
  let music: FakeMusic;
  let party: TestParty;
  let isSpotifyDown: boolean;
  let release: () => void;

  beforeEach(() => {
    store = new KvStore(':memory:');
    isSpotifyDown = false;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    music = createFakeMusic({ trackGate: () => gate });
    const songData = music.track;

    music.track = async (spotifyId) => {
      const data = await songData(spotifyId);

      if (isSpotifyDown) {
        throw new MusicError('failed');
      }

      return data;
    };
  });
  afterEach(async () => {
    release();
    await party.whenDeckIdle();
    await party.stop();
    store.close();
  });

  const nextEventLoopTurns = async (): Promise<void> => {
    for (let turns = 0; turns < 20; turns += 1) {
      await nextEventLoopTurn();
    }
  };

  const goOnWith = async (saved: GameState): Promise<void> => {
    await createGameDocument(store).set(saved);
    party = await startLinkOnlyApp({ store, music });
    await nextEventLoopTurns();
  };

  const AT_ONCE: [string, GameState, Request, object][] = [
    ['a Pause', placing, byHost('/game/pause'), { table: { paused: true } }],
    ['a Resume', setPaused(placing, true, NOW), byHost('/game/resume'), { table: { paused: false } }],
    [
      'an Undo',
      revealed,
      byHost('/game/undo', { move: 'answer', depth: revealed.undo.length }),
      { table: { turn: { id: turnId, step: 'placing' } } },
    ],
    ['a Selection', placing, byPhone(ACTIVE, '/select', { position: 1 }), { table: { turn: { selection: 1 } } }],
    [
      'a Confirmed selection',
      placing,
      byPhone(ACTIVE, '/confirm', { position: 1 }),
      { table: { turn: { position: 1 } } },
    ],
    ['an Answer', confirmed, byPhone(ACTIVE, '/answer', { position: 0 }), { table: { turn: { step: 'revealed' } } }],
    [
      'a Verdict',
      revealed,
      byHost('/game/verdict', { accepted: true, turnId }),
      { table: { turn: { answer: { verdict: 'given' } } } },
    ],
    ['a setting', placing, byHost('/game/settings', { songStart: 45 }), { settings: { songStart: 45 } }],
    [
      'the removal of a player who is not active',
      placing,
      removal(OTHER),
      { players: [{ id: 'p1' }, { id: ACTIVE }], table: { turn: { id: turnId } } },
    ],
    ['End game', placing, byHost('/game/end-game'), { phase: 'lobby', table: null }],
  ];

  describe.each([
    { spotify: 'loads the Card', isDown: false },
    { spotify: 'fails', isDown: true },
  ])('and Spotify $spotify', ({ isDown }) => {
    it.each(AT_ONCE)('saves %s at once', async (_name, saved, request, expected) => {
      isSpotifyDown = isDown;

      if (isDown) {
        release();
      }

      await goOnWith(saved);

      expect((await request(party)).status).toBe(204);
      expect(await party.game()).toMatchObject(expected);
    });
  });

  const drawn = { spotifyId: NEXT_CARD_ID };
  const NEEDS_CARD: [string, GameState, Request, object][] = [
    ['Next', revealed, byHost('/game/next', { turnId }), { phase: 'playing', table: { turn: { card: drawn } } }],
    ['a Skip', placing, byPhone(ACTIVE, '/skip'), { table: { turn: { playerId: ACTIVE, card: drawn } } }],
    [
      'a Trade',
      withPlayer(placing, OTHER, { tokens: TOKENS_FOR_TRADE }),
      byPhone(OTHER, '/trade'),
      { table: { lastTrade: { playerId: OTHER, card: drawn } } },
    ],
    ['Omit song', placing, byHost('/game/omit-song', { turnId }), { table: { turn: { card: drawn } } }],
    [
      'Omit song after the reveal',
      revealed,
      byHost('/game/omit-song', { turnId }),
      { table: { turn: { card: drawn } } },
    ],
    [
      'a join',
      placing,
      (current) => current.send('/api/join', { name: 'Zuza' }),
      { players: [{}, {}, {}, { name: 'Zuza', timeline: [drawn] }] },
    ],
    ['the removal of the Active player', placing, removal(ACTIVE), { table: { turn: { card: drawn } } }],
  ];

  it.each(NEEDS_CARD)('makes %s wait for the Card', async (_name, saved, request, expected) => {
    await goOnWith(saved);
    const before = await party.game();
    const answered = request(party);
    await nextEventLoopTurns();
    expect(await party.game()).toEqual(before);

    release();

    expect((await answered).ok).toBe(true);
    expect(await party.game()).toMatchObject(expected);
  });

  it.each(NEEDS_CARD)('refuses %s when Spotify keeps failing, and saves nothing', async (_name, saved, request) => {
    isSpotifyDown = true;
    release();
    await goOnWith(saved);
    const before = await party.game();

    expect(await errorOf(await request(party))).toEqual({ status: 400, error: 'spotify-failed' });
    expect(await party.game()).toEqual(before);
    expect(await store.get('switchedOffSongs')).toBeNull();
  });

  it('refuses a Skip that waits when a Pause is saved first', async () => {
    await goOnWith(placing);
    const skip = byPhone(ACTIVE, '/skip')(party);
    await nextEventLoopTurns();
    expect((await byHost('/game/pause')(party)).status).toBe(204);
    release();

    expect(await errorOf(await skip)).toEqual({ status: 400, error: 'paused' });
  });
});

describe('the swap of a Song that Spotify cannot play, while the next Card still loads', () => {
  let music: FakeMusic;
  let party: TestParty;
  let active: JoinedPlayer;
  let ready: Card;
  let unavailable: Card;
  let nextId: string;
  let skip: Promise<Response>;
  let release: () => void;

  const untilTurnHas = async ({ spotifyId }: Card): Promise<void> => {
    while (startedGame(await party.game()).table.turn.card.spotifyId !== spotifyId) {
      await nextEventLoopTurn();
    }
  };

  const playedSongs = (): string[] => music.calls.flatMap((call) => (call.action === 'play' ? [call.trackUri] : []));

  beforeEach(async () => {
    let gate: Promise<void> | undefined;
    release = () => undefined;
    music = createFakeMusic({ trackGate: async () => gate });
    party = await startLinkOnlyApp({ music });
    const joinedPlayers = await party.startGame(LINK_ONLY_GUESTS);
    await party.whenDeckIdle();
    gate = new Promise((resolve) => (release = resolve));
    const { table } = startedGame(await party.game());
    active = joinedPlayers.find(({ playerId }) => playerId === table.turn.playerId)!;
    [ready, unavailable] = table.deck;
    [nextId] = table.upcoming;
    const play = music.player.play;

    music.player.play = async (trackUri, ...rest) => {
      if (trackUri === `spotify:track:${unavailable.spotifyId}`) {
        throw new MusicError('song-unavailable');
      }

      return play(trackUri, ...rest);
    };

    await party.send('/api/player/skip', {}, active);
    expect((await party.game()).table).toMatchObject({ turn: { card: ready } });
    skip = party.send('/api/player/skip', {}, active);
    await untilTurnHas(unavailable);
  });
  afterEach(async () => {
    release();
    await skip;
    await party.whenDeckIdle();
    await party.stop();
  });

  it('waits for the Card, and a Selection is saved in the meantime', async () => {
    expect((await party.send('/api/player/select', { position: 1 }, active)).status).toBe(204);
    expect((await party.game()).table).toMatchObject({
      deck: [],
      turn: { card: unavailable, selection: 1, problem: null },
    });

    release();
    expect((await skip).status).toBe(204);
    expect((await party.game()).table).toMatchObject({ turn: { card: { spotifyId: nextId }, problem: null } });
    expect(playedSongs().at(-1)).toBe(`spotify:track:${nextId}`);
  });

  it('plays the old Song once when an Undo comes first', async () => {
    const playedBefore = playedSongs().length;
    const undo = party.send('/api/host/game/undo', { move: 'skip', depth: 2 });
    await untilTurnHas(ready);

    release();
    expect((await undo).status).toBe(204);
    expect((await skip).status).toBe(204);
    expect((await party.game()).table).toMatchObject({ turn: { card: ready } });
    expect(playedSongs().slice(playedBefore)).toEqual([`spotify:track:${ready.spotifyId}`]);
  });
});
