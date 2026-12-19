import { DEFAULT_SETTINGS, PLAYER_COLORS, type PlayerView } from '../../shared/game';
import { finishGame } from './ending';
import { skip } from './spend';
import type { GameState } from './state';
import {
  giveAnswer,
  newTurn,
  confirmSelection,
  reveal,
  select,
  setCover,
  setDuration,
  setProblem,
  start,
  withTurn,
} from './turn';
import { recordUndo } from './undo';
import { hostView, playerView } from './views';

const AT = '2026-12-07T18:00:00.000Z';
const STATE: GameState = {
  phase: 'lobby',
  target: 10,
  settings: DEFAULT_SETTINGS,
  result: null,
  undo: [],
  players: [
    {
      id: 'p1',
      name: 'Kasia',
      color: PLAYER_COLORS[0],
      avatar: 'avatar-1',
      playerKey: 'secret-1',
      joinedAt: AT,
      phone: true,
      tokens: 2,
      timeline: [],
      stats: { steals: 0, right: 0 },
    },
    {
      id: 'p2',
      name: 'Ola',
      color: PLAYER_COLORS[1],
      avatar: 'avatar-2',
      playerKey: 'secret-2',
      joinedAt: AT,
      phone: true,
      tokens: 2,
      timeline: [],
      stats: { steals: 0, right: 0 },
    },
  ],
  removed: [],
  table: null,
};
const PUBLIC_PLAYERS = [
  {
    id: 'p1',
    name: 'Kasia',
    color: PLAYER_COLORS[0],
    avatar: 'avatar-1',
    phone: true,
    tokens: 2,
    timeline: [],
    stats: { steals: 0, right: 0 },
  },
  {
    id: 'p2',
    name: 'Ola',
    color: PLAYER_COLORS[1],
    avatar: 'avatar-2',
    phone: true,
    tokens: 2,
    timeline: [],
    stats: { steals: 0, right: 0 },
  },
];

const SECRET = { spotifyId: 'SecretSpotifyId123', title: 'Hidden Title', artist: 'Hidden Artist', year: 1966 };
const COVER = 'https://i.scdn.co/image/hidden-cover';
const STARTERS = [
  { spotifyId: 'start-1', title: 'Baśka', artist: 'Wilki', year: 1992 },
  { spotifyId: 'start-2', title: 'Kolorowe jarmarki', artist: 'Maryla Rodowicz', year: 1977 },
];
const playing = start(STATE, { cards: [...STARTERS, SECRET], collections: ['aaae0001'], random: () => 0 });

const expectNoSecret = (view: unknown): void => {
  const json = JSON.stringify(view);
  [SECRET.spotifyId, SECRET.title, SECRET.artist, String(SECRET.year), COVER].forEach((secret) =>
    expect(json).not.toContain(secret),
  );
};

describe('views', () => {
  it('shows the host the players without their tokens', () => {
    const view = hostView(STATE);

    expect(view).toEqual({
      phase: 'lobby',
      players: PUBLIC_PLAYERS,
      table: null,
      turnId: null,
      problem: null,
      songDurationMs: null,
      revealedSpotifyId: null,
      target: 10,
      settings: DEFAULT_SETTINGS,
      standings: null,
      undo: null,
    });
    expect(JSON.stringify(view)).not.toContain('secret');
  });

  it('shows a player their own player and the table, without any Player key', () => {
    const view = playerView(STATE, 'p2');

    expect(view).toEqual({
      phase: 'lobby',
      answerMode: 'type',
      answerMs: 20_000,
      me: PUBLIC_PLAYERS[1],
      players: PUBLIC_PLAYERS,
      table: null,
      standings: null,
      selection: null,
    });
    expect(JSON.stringify(view)).not.toContain('secret');
  });

  it('has no view for a player who is not in the game', () => {
    expect(playerView(STATE, 'gone')).toBeUndefined();
  });

  it('shows the timelines, the order and whose turn it is, but nothing of the song before the reveal', () => {
    const view = hostView(playing);

    expect(view.table).toEqual({
      paused: false,
      turnSkip: [],
      round: 1,
      target: 10,
      trade: null,
      lastRound: false,
      tieBreak: null,
      order: ['p2', 'p1'],
      collections: ['aaae0001'],
      turn: {
        playerId: 'p2',
        step: 'placing',
        position: null,
        confirmedSelection: null,
        selection: null,
        steal: null,
        clock: null,
        ask: null,
        reveal: null,
      },
    });
    expect(view.players.map(({ timeline }) => timeline)).toEqual([
      [{ title: 'Kolorowe jarmarki', artist: 'Maryla Rodowicz', year: 1977 }],
      [{ title: 'Baśka', artist: 'Wilki', year: 1992 }],
    ]);
    expectNoSecret(view);
    expectNoSecret(playerView(playing, 'p1'));
    expectNoSecret(playerView(playing, 'p2'));
    expectNoSecret(hostView(setCover(playing, SECRET.spotifyId, COVER)));
  });

  it('shows a Confirmed selection as the pointed one, the position of the Answer after the Answer, and no song data', () => {
    const confirmed = confirmSelection(playing, 'p2', 0);
    expect(hostView(confirmed).table?.turn).toMatchObject({ step: 'placing', position: null, confirmedSelection: 0 });
    expectNoSecret(hostView(confirmed));

    const answered = withTurn(giveAnswer(playing, 'p2', 0), { step: 'stealing' });
    expect(hostView(answered).table?.turn).toMatchObject({ step: 'stealing', position: 0, confirmedSelection: null });
    expectNoSecret(hostView(answered));
    expectNoSecret(playerView(answered, 'p1'));
  });

  it('shows a Selection that is not confirmed yet, and drops it after the confirm and in other steps', () => {
    const withSelection = select(playing, 'p2', 1);
    expect(hostView(withSelection).table?.turn).toMatchObject({
      position: null,
      confirmedSelection: null,
      selection: 1,
    });
    expectNoSecret(hostView(withSelection));

    const confirmed = confirmSelection(withSelection, 'p2', 1);
    expect(hostView(confirmed).table?.turn).toMatchObject({ confirmedSelection: 1, selection: null });

    const moved = select(confirmed, 'p2', 0);
    expect(hostView(moved).table?.turn).toMatchObject({ confirmedSelection: 1, selection: 0 });

    const revealed = withTurn(giveAnswer(withSelection, 'p2', 1), { step: 'stealing' });
    expect(hostView(revealed).table?.turn).toMatchObject({ position: 1, selection: null });
  });

  it('gives only the host the id of the turn, also before the reveal, and the id does not hold the song', () => {
    const { turnId } = hostView(playing);
    expect(turnId).toBe(playing.table?.turn.id);
    expect(turnId).not.toContain(SECRET.spotifyId);
    expect(playerView(playing, 'p1')).not.toHaveProperty('turnId');
  });

  it('gives every turn its own random id, also a repeat of the same player', () => {
    const ids = new Set(Array.from({ length: 20 }, () => newTurn('p1', SECRET).id));
    expect(ids.size).toBe(20);
    expect([...ids][0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('gives only the host the length of the song, and not for a song the turn moved past', () => {
    expect(hostView(setDuration(playing, SECRET.spotifyId, 225_000)).songDurationMs).toBe(225_000);
    expect(hostView(setDuration(playing, 'other', 225_000)).songDurationMs).toBeNull();
    expect(playerView(setDuration(playing, SECRET.spotifyId, 225_000), 'p1')).not.toHaveProperty('songDurationMs');
  });

  it('shows the song, the cover and the outcome to everyone after the reveal', () => {
    const revealed = setCover(reveal(giveAnswer(playing, 'p2', 0)), SECRET.spotifyId, COVER);
    const shown = {
      turnId: revealed.table?.turn.id,
      card: { title: 'Hidden Title', artist: 'Hidden Artist', year: 1966 },
      cover: COVER,
      outcome: 'right',
      answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
      steals: [],
      stolenBy: null,
    };

    expect(hostView(revealed).table?.turn.reveal).toEqual(shown);
    expect((playerView(revealed, 'p1') as PlayerView).table?.turn.reveal).toEqual(shown);
    expect(JSON.stringify(hostView(revealed).table)).not.toContain(SECRET.spotifyId);
  });

  it('gives the host the Spotify id of the song only after the reveal, and never to a phone', () => {
    const revealed = reveal(giveAnswer(playing, 'p2', 0));
    expect(hostView(playing).revealedSpotifyId).toBeNull();
    expect(hostView(revealed).revealedSpotifyId).toBe(SECRET.spotifyId);
    expect(JSON.stringify(playerView(revealed, 'p1'))).not.toContain(SECRET.spotifyId);
  });

  it('keeps the typed answer out of every view until the reveal', () => {
    const typed = { title: 'Typed Secret Title', artist: 'Typed Secret Artist' };
    const answered = giveAnswer(playing, 'p2', 0, typed);

    [hostView(answered), playerView(answered, 'p1'), playerView(answered, 'p2')].forEach((view) => {
      expect(JSON.stringify(view)).not.toContain('Typed Secret');
      expect(JSON.stringify(view)).not.toContain('tokenGranted');
    });
  });

  it('shows the typed answer, the verdict and the token to everyone after the reveal', () => {
    const typed = { title: 'hidden title', artist: 'HIDDEN ARTIST' };
    const revealed = reveal(giveAnswer(playing, 'p2', 0, typed));
    const answer = {
      title: 'hidden title',
      artist: 'HIDDEN ARTIST',
      mode: 'type',
      verdict: 'given',
      tokenGranted: true,
    };

    expect(hostView(revealed).table?.turn.reveal?.answer).toEqual(answer);
    expect((playerView(revealed, 'p1') as PlayerView).table?.turn.reveal?.answer).toEqual(answer);
    expect(hostView(revealed).players.map(({ tokens }) => tokens)).toEqual([2, 3]);
  });

  it('shows the music problem to the host only', () => {
    const failing = setProblem(playing, SECRET.spotifyId, 'speaker-offline');

    expect(hostView(failing).problem).toBe('speaker-offline');
    expect(JSON.stringify(playerView(failing, 'p1'))).not.toContain('speaker-offline');
  });

  it('says "last round" once a player has the target, and shows the ranking after the end', () => {
    const atTarget: GameState = {
      ...playing,
      table: { ...playing.table!, target: 1 },
    };
    const ended = finishGame(atTarget);

    expect(hostView(playing).table?.lastRound).toBe(false);
    expect(hostView(atTarget).table?.lastRound).toBe(true);
    expect((playerView(atTarget, 'p1') as PlayerView).table?.lastRound).toBe(true);
    expect(hostView(ended)).toMatchObject({ phase: 'ended', standings: ended.result });
    expect(hostView(ended).table?.lastRound).toBe(false);
    expect((playerView(ended, 'p1') as PlayerView).standings).toEqual(ended.result);
    expectNoSecret(hostView(ended));
  });

  it('never shows the undo snapshots after a skip: the snapshot holds the hidden song and `drawn` holds the card that took its place', () => {
    const drawn = { spotifyId: 'DrawnSong456', title: 'Drawn Title', artist: 'Drawn Artist', year: 1955 };
    const game = start(STATE, { cards: [...STARTERS, SECRET, drawn], collections: ['aaae0001'], random: () => 0 });
    const moved = recordUndo(game, 'skip', 'p2', skip(game, 'p2'));
    expect(moved.undo).toHaveLength(1);

    [hostView(moved), playerView(moved, 'p1'), playerView(moved, 'p2')].forEach((view) => {
      expectNoSecret(view);
      const json = JSON.stringify(view);
      expect(json).not.toContain('snapshot');
      expect(json).not.toContain('drawn');
      expect(json).not.toContain(drawn.title);
    });
  });
});
