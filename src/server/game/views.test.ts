import { DEFAULT_SETTINGS, PLAYER_COLORS, type PlayerView } from '../../shared/game';
import { withPlayer } from '../testing/gameFixtures';
import { finishGame } from './ending';
import { setPaused } from './hostActions';
import { playMove } from './move';
import { setCover, setDuration, setProblem } from './musicResults';
import { skip } from './spend';
import { start } from './startGame';
import type { GameState, PlayingGame, Table } from './state';
import { startSteal } from './steal';
import { placingTurnOf, withTurn } from './table';
import { giveAnswer, newTurn, confirmSelection, reveal, select } from './turn';
import { recordUndo, undoLast } from './undo';
import { tvView, playerView } from './views';

const AT = '2026-12-07T18:00:00.000Z';
const STATE: GameState = {
  phase: 'lobby',
  introId: null,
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
const NO_SPENDS = { canSkipSong: false, canTrade: false, canSteal: false };

const SECRET = {
  songId: 'SecretSpotifyId123',
  sources: { spotifyId: 'SecretSpotifyId123', file: 'hidden/Secret path.mp3' },
  title: 'Hidden Title',
  artist: 'Hidden Artist',
  year: 1966,
};
const COVER = 'https://i.scdn.co/image/hidden-cover';
const STARTERS = [
  { songId: 'start-1', sources: { spotifyId: 'start-1' }, title: 'Baśka', artist: 'Wilki', year: 1992 },
  {
    songId: 'start-2',
    sources: { spotifyId: 'start-2' },
    title: 'Kolorowe jarmarki',
    artist: 'Maryla Rodowicz',
    year: 1977,
  },
];
const playing = start(STATE, { cards: [...STARTERS, SECRET], collections: ['fx-oldies'], random: () => 0 });

const expectNoSecret = (view: unknown): void => {
  const json = JSON.stringify(view);
  [SECRET.songId, SECRET.sources.file, SECRET.title, SECRET.artist, String(SECRET.year), COVER].forEach((secret) =>
    expect(json).not.toContain(secret),
  );
};

describe('views', () => {
  it('shows the TV the players without their tokens', () => {
    const view = tvView(STATE);

    expect(view).toEqual({
      phase: 'lobby',
      players: PUBLIC_PLAYERS.map((player) => ({ ...player, ...NO_SPENDS, away: false })),
      table: null,
      turnId: null,
      problem: null,
      songDurationMs: null,
      songPlayId: null,
      hostDataVersions: { collections: '', music: '' },
      revealedSpotifyId: null,
      target: 10,
      settings: DEFAULT_SETTINGS,
      standings: null,
      undo: null,
      next: null,
      canOmitSong: false,
      introId: null,
    });
    expect(JSON.stringify(view)).not.toContain('secret');
  });

  it('shows a player their own player and the table, without any Player key', () => {
    const view = playerView(STATE, 'p2');

    expect(view).toEqual({
      phase: 'lobby',
      answerMode: 'type',
      answerMs: 20_000,
      target: 10,
      times: { selection: 60, answerVoice: 10, answerType: 20, steal: 10, thiefSelection: 10, autoAdvance: 20 },
      me: { ...PUBLIC_PLAYERS[1], ...NO_SPENDS },
      players: PUBLIC_PLAYERS,
      table: null,
      standings: null,
      selection: null,
      phoneHost: null,
    });
    expect(JSON.stringify(view)).not.toContain('secret');
  });

  it('gives the phone the target and the times that the host set, and no other setting', () => {
    const times = { selection: 45, answerVoice: 8, answerType: 15, steal: 9, thiefSelection: 12, autoAdvance: 30 };
    const view = playerView({ ...STATE, target: 15, settings: { ...DEFAULT_SETTINGS, times, songStart: 25 } }, 'p2');

    expect(view).toMatchObject({ target: 15, times });
    expect(view).not.toHaveProperty('settings');
    expect(view).not.toHaveProperty('songStart');
  });

  it('has no view for a player who is not in the game', () => {
    expect(playerView(STATE, 'gone')).toBeUndefined();
  });

  it('shows the timelines, the order and whose turn it is, but nothing of the song before the reveal', () => {
    const view = tvView(playing);

    expect(view.table).toEqual({
      paused: false,
      turnSkip: [],
      round: 1,
      target: 10,
      trade: null,
      lastRound: false,
      tieBreak: null,
      order: ['p2', 'p1'],
      collections: ['fx-oldies'],
      turn: {
        playerId: 'p2',
        cardKey: expect.any(String),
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
    expectNoSecret(tvView(setCover(playing, SECRET.songId, COVER)));
  });

  it('tells the TV who plays after Next, but nothing of the card of that Turn', () => {
    const NOW = { songId: 'now-1', sources: { spotifyId: 'now-1' }, title: 'Now', artist: 'Now Artist', year: 2001 };
    const twoTurns = start(STATE, { cards: [...STARTERS, NOW, SECRET], collections: ['fx-oldies'], random: () => 0 });
    const revealed = reveal(giveAnswer(twoTurns, twoTurns.table.turn.playerId, 0));
    const other = revealed.table.order.find((id) => id !== revealed.table.turn.playerId);

    expect(revealed.table.deck).toEqual([SECRET]);
    expect(tvView(revealed).next).toEqual({ kind: 'turn', playerId: other });
    expectNoSecret(tvView(revealed));
  });

  it('tells the TV that Next starts a Turn while the Deck has cards only in the upcoming ones', () => {
    const oneTurn = start(STATE, { cards: [...STARTERS, SECRET], collections: ['fx-oldies'], random: () => 0 });
    const revealed = reveal(giveAnswer(oneTurn, oneTurn.table.turn.playerId, 0));
    const other = revealed.table.order.find((id) => id !== revealed.table.turn.playerId);
    const loading = { ...revealed, table: { ...revealed.table, deck: [], upcoming: ['upcoming-1'] } };

    expect(tvView(loading).next).toEqual({ kind: 'turn', playerId: other });
  });

  it('tells the TV and the Phone host, but no other phone, if the Card of the Turn can change now', () => {
    const settings = { ...DEFAULT_SETTINGS, phoneHost: 'p1' };
    const lastCard: PlayingGame = { ...playing, settings };
    const withTable = (change: Partial<Table>): PlayingGame => ({
      ...lastCard,
      table: { ...lastCard.table, ...change },
    });
    const withDeck = withTable({ deck: [SECRET] });
    const games: Record<string, GameState> = {
      lobby: { ...STATE, settings },
      'a Card in the Deck': withDeck,
      'only a Card that still loads': withTable({ upcoming: ['upcoming-1'] }),
      'the last Card in play': lastCard,
      'a Pause': setPaused(withDeck, true),
      'after the Answer': startSteal(giveAnswer(withDeck, 'p2', 0), Date.parse(AT)),
      'after the Reveal': reveal(giveAnswer(withDeck, 'p2', 0)),
      ended: finishGame(withDeck),
    };
    const seenBy = (see: (state: GameState) => unknown): Record<string, unknown> =>
      Object.fromEntries(Object.entries(games).map(([name, state]) => [name, see(state)]));
    const expected = {
      lobby: false,
      'a Card in the Deck': true,
      'only a Card that still loads': true,
      'the last Card in play': false,
      'a Pause': false,
      'after the Answer': true,
      'after the Reveal': true,
      ended: false,
    };

    expect(seenBy((state) => tvView(state).canOmitSong)).toEqual(expected);

    const canPhoneHostOmit = (state: GameState): boolean | undefined => {
      const { phoneHost } = playerView(state, 'p1') as PlayerView;

      return phoneHost && 'canOmitSong' in phoneHost ? phoneHost.canOmitSong : undefined;
    };

    expect(seenBy(canPhoneHostOmit)).toEqual({
      ...expected,
      lobby: undefined,
      ended: undefined,
    });
    expect(JSON.stringify(playerView(withDeck, 'p2'))).not.toContain('canOmitSong');
  });

  it('shows a Confirmed selection as the pointed one, the position of the Answer after the Answer, and no song data', () => {
    const confirmed = confirmSelection(playing, 'p2', 0);
    expect(tvView(confirmed).table?.turn).toMatchObject({ step: 'placing', position: null, confirmedSelection: 0 });
    expectNoSecret(tvView(confirmed));

    const answered = startSteal(giveAnswer(playing, 'p2', 0), Date.parse(AT));
    expect(tvView(answered).table?.turn).toMatchObject({ step: 'stealing', position: 0, confirmedSelection: null });
    expectNoSecret(tvView(answered));
    expectNoSecret(playerView(answered, 'p1'));
  });

  it('tells the phone and each TV row what the player may spend tokens on now', () => {
    const nowMs = Date.parse(AT);
    const open = startSteal(giveAnswer(playing, 'p2', 0), nowMs);
    const p1 = { canSkipSong: false, canTrade: false, canSteal: true };
    const p2 = { canSkipSong: false, canTrade: false, canSteal: false };

    expect(playerView(open, 'p1', { nowMs })).toMatchObject({ me: p1 });
    expect(playerView(open, 'p2', { nowMs })).toMatchObject({ me: p2 });
    expect(tvView(open, nowMs).players).toMatchObject([p1, p2]);
    expect((playerView(open, 'p1', { nowMs }) as PlayerView).players[1]).not.toHaveProperty('canSteal');
    expect(playerView(open, 'p1', { nowMs: nowMs + 10_000 })).toMatchObject({ me: { canSteal: false } });
  });

  it('tells the TV that a Phoneless player with a Turn skip can steal', () => {
    const nowMs = Date.parse(AT);
    const joined = { ...playing.players[0], id: 'p3', phone: false };
    const open = startSteal(giveAnswer({ ...playing, players: [...playing.players, joined] }, 'p2', 0), nowMs);
    const withTurnSkip: GameState = { ...open, table: { ...open.table, turnSkip: ['p3'] } };

    expect(tvView(withTurnSkip, nowMs)).toMatchObject({
      table: { turnSkip: ['p3'] },
      players: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3', phone: false, canSteal: true }],
    });
  });

  it('shows a Selection that is not confirmed yet, and drops it after the confirm and in other steps', () => {
    const withSelection = select(playing, 'p2', 1);
    expect(tvView(withSelection).table?.turn).toMatchObject({
      position: null,
      confirmedSelection: null,
      selection: 1,
    });
    expectNoSecret(tvView(withSelection));

    const confirmed = confirmSelection(withSelection, 'p2', 1);
    expect(tvView(confirmed).table?.turn).toMatchObject({ confirmedSelection: 1, selection: null });

    const saved = withTurn(confirmed, { ...placingTurnOf(confirmed.table), selection: 0 });
    expect(tvView(saved).table?.turn).toMatchObject({ confirmedSelection: 1, selection: null });

    const revealed = startSteal(giveAnswer(withSelection, 'p2', 1), Date.parse(AT));
    expect(tvView(revealed).table?.turn).toMatchObject({ position: 1, selection: null });
  });

  it('gives no hint in a Selection if its Position is right: the views of two Positions differ only in its number', () => {
    const [right, wrong] = [0, 1].map((position) => select(playing, 'p2', position));

    const turnWithoutSelection = (state: GameState) => {
      const { selection: _selection, ...turn } = tvView(state).table!.turn;

      return turn;
    };

    expect(turnWithoutSelection(right)).toEqual(turnWithoutSelection(wrong));
    expect(tvView(right).table?.turn.reveal).toBeNull();
    [right, wrong].forEach((state) => {
      expectNoSecret(tvView(state));
      expectNoSecret(playerView(state, 'p1'));
    });
  });

  it('shows each tap of the Thief to the whole table, with no hint if its Position is right', () => {
    const NOW_MS = 1_000;
    const play = (state: GameState, move: Parameters<typeof playMove>[1]): GameState => playMove(state, move, NOW_MS);
    const twoCards = withPlayer(playing, 'p2', { timeline: [...STARTERS].reverse() });
    const claimed = play(startSteal(giveAnswer(twoCards, 'p2', 2), NOW_MS), {
      kind: 'claim-steal',
      playerId: 'p1',
      by: 'player',
    });
    const tapped = [0, 1].map((position) => play(claimed, { kind: 'select-steal', playerId: 'p1', position }));
    const viewsOf = (state: GameState) => [
      tvView(state, NOW_MS),
      playerView(state, 'p1', { nowMs: NOW_MS }) as PlayerView,
      playerView(state, 'p2', { nowMs: NOW_MS }) as PlayerView,
    ];
    const thiefIn = ({ table }: Pick<PlayerView, 'table'>) => table?.turn.steal?.thief;

    expect(viewsOf(claimed).map(thiefIn)).toEqual(
      Array.from({ length: 3 }, () => ({ playerId: 'p1', selecting: true, selection: null })),
    );

    tapped.forEach((state, selection) =>
      viewsOf(state).forEach((view, i) => {
        const thief = { playerId: 'p1', selecting: true, selection };
        const [before, { table }] = [viewsOf(claimed)[i], view];
        const steal = { ...before.table!.turn.steal!, thief };

        expect(view).toEqual({ ...before, table: { ...table, turn: { ...before.table!.turn, steal } } });
        expect(table!.turn.reveal).toBeNull();
        expectNoSecret(view);
      }),
    );
  });

  it('gives only the TV the id of the turn, also before the reveal, and the id does not hold the song', () => {
    const { turnId } = tvView(playing);
    expect(turnId).toBe(playing.table?.turn.id);
    expect(turnId).not.toContain(SECRET.songId);
    expect(playerView(playing, 'p1')).not.toHaveProperty('turnId');
  });

  it('names the Card of the Turn with a key that is not the turn id: a new Card gets a new key, a Trade and an Undo keep it', () => {
    const NOW_MS = 1_000;
    const cards = [
      ...STARTERS,
      SECRET,
      ...['d1', 'd2', 'd3', 'd4'].map((id, i) => ({ ...SECRET, songId: id, year: 1950 + i })),
    ];
    const rich = {
      ...start(STATE, { cards, collections: ['fx-oldies'], random: () => 0 }),
      players: STATE.players.map((player) => ({ ...player, tokens: 5 })),
    };
    const active = rich.table.turn.playerId;
    const cardKey = (state: GameState): string => tvView(state, NOW_MS).table!.turn.cardKey;
    const play = (state: GameState, move: Parameters<typeof playMove>[1]): GameState => playMove(state, move, NOW_MS);
    const turnId = rich.table.turn.id;

    const trader = rich.players.find(({ id }) => id !== active)!.id;
    const traded = play(rich, { kind: 'trade', playerId: trader, by: 'player' });
    const skipped = play(rich, { kind: 'skip', playerId: active });
    const omitted = play(rich, { kind: 'omit-song', turnId });

    expect(cardKey(rich)).not.toContain(turnId);
    expect(turnId).not.toContain(cardKey(rich));
    expect((playerView(rich, active, { nowMs: NOW_MS }) as PlayerView).table!.turn.cardKey).toBe(cardKey(rich));
    expectNoSecret(tvView(rich, NOW_MS).table!.turn);
    expect(cardKey(traded)).toBe(cardKey(rich));
    expect(cardKey(undoLast(skipped, NOW_MS))).toBe(cardKey(rich));
    expect([skipped, omitted].map(cardKey).filter((key) => key === cardKey(rich))).toEqual([]);
  });

  it('gives every turn its own random id, also a repeat of the same player', () => {
    const ids = new Set(Array.from({ length: 20 }, () => newTurn('p1', SECRET).id));
    expect(ids.size).toBe(20);
    expect([...ids][0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('gives only the TV the length of the song, and not for a song the turn moved past', () => {
    expect(tvView(setDuration(playing, SECRET.songId, 225_000)).songDurationMs).toBe(225_000);
    expect(tvView(setDuration(playing, 'other', 225_000)).songDurationMs).toBeNull();
    expect(playerView(setDuration(playing, SECRET.songId, 225_000), 'p1')).not.toHaveProperty('songDurationMs');
  });

  it('shows the song, the cover and the outcome to everyone after the reveal', () => {
    const revealed = setCover(reveal(giveAnswer(playing, 'p2', 0)), SECRET.songId, COVER);
    const shown = {
      turnId: revealed.table?.turn.id,
      card: { title: 'Hidden Title', artist: 'Hidden Artist', year: 1966 },
      cover: COVER,
      outcome: 'right',
      answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
      steals: [],
      stolenBy: null,
      timedOutThief: null,
    };

    expect(tvView(revealed).table?.turn.reveal).toEqual(shown);
    expect((playerView(revealed, 'p1') as PlayerView).table?.turn.reveal).toEqual(shown);
    expect(JSON.stringify(tvView(revealed).table)).not.toContain(SECRET.songId);
  });

  it('gives the TV the Spotify id of the song only after the reveal, and never to a phone', () => {
    const revealed = reveal(giveAnswer(playing, 'p2', 0));
    expect(tvView(playing).revealedSpotifyId).toBeNull();
    expect(tvView(revealed).revealedSpotifyId).toBe(SECRET.songId);
    expect(JSON.stringify(playerView(revealed, 'p1'))).not.toContain(SECRET.songId);
  });

  it('gives no screen the path of the Song file, also after the reveal, and no Spotify id of a Song without one', () => {
    const onlyFile = { ...SECRET, songId: 'file123', sources: { file: SECRET.sources.file } };
    const game = start(STATE, { cards: [...STARTERS, onlyFile], collections: [], random: () => 0 });
    const revealed = reveal(giveAnswer(game, 'p2', 0));
    const views = [game, revealed].flatMap((state) => [
      tvView(state),
      playerView(state, 'p1'),
      playerView(state, 'p2'),
    ]);

    expect(JSON.stringify(views)).not.toContain(SECRET.sources.file);
    expect(tvView(revealed).revealedSpotifyId).toBeNull();
  });

  it('keeps the typed answer out of every view until the reveal', () => {
    const typed = { title: 'Typed Secret Title', artist: 'Typed Secret Artist' };
    const answered = giveAnswer(playing, 'p2', 0, typed);

    [tvView(answered), playerView(answered, 'p1'), playerView(answered, 'p2')].forEach((view) => {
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

    expect(tvView(revealed).table?.turn.reveal?.answer).toEqual(answer);
    expect((playerView(revealed, 'p1') as PlayerView).table?.turn.reveal?.answer).toEqual(answer);
    expect(tvView(revealed).players.map(({ tokens }) => tokens)).toEqual([2, 3]);
  });

  it('shows the music problem to the TV only', () => {
    const failing = setProblem(playing, SECRET.songId, 'speaker-offline');

    expect(tvView(failing).problem).toBe('speaker-offline');
    expect(JSON.stringify(playerView(failing, 'p1'))).not.toContain('speaker-offline');
  });

  it('marks the Away players on their TV rows, and nobody when no one says who is Away', () => {
    const awayOf = (view: ReturnType<typeof tvView>) => view.players.map(({ id, away }) => [id, away]);

    expect(
      awayOf(
        tvView(STATE, 0, {
          isAway: (playerId) => playerId === 'p2',
          songPlayId: null,
          hostDataVersions: { collections: '', music: '' },
        }),
      ),
    ).toEqual([
      ['p1', false],
      ['p2', true],
    ]);
    expect(awayOf(tvView(STATE))).toEqual([
      ['p1', false],
      ['p2', false],
    ]);
  });

  it('says "last round" once a player has the target, and shows the ranking after the end', () => {
    const atTarget: GameState = {
      ...playing,
      table: { ...playing.table, target: 1 },
    };
    const ended = finishGame(atTarget);

    expect(tvView(playing).table?.lastRound).toBe(false);
    expect(tvView(atTarget).table?.lastRound).toBe(true);
    expect((playerView(atTarget, 'p1') as PlayerView).table?.lastRound).toBe(true);
    expect(tvView(ended)).toMatchObject({ phase: 'ended', standings: ended.result });
    expect(tvView(ended).table?.lastRound).toBe(false);
    expect((playerView(ended, 'p1') as PlayerView).standings).toEqual(ended.result);
    expectNoSecret(tvView(ended));
  });

  it('never shows the undo snapshots after a skip: the snapshot holds the hidden song and `drawn` holds the card that took its place', () => {
    const drawn = {
      songId: 'DrawnSong456',
      sources: { spotifyId: 'DrawnSong456' },
      title: 'Drawn Title',
      artist: 'Drawn Artist',
      year: 1955,
    };
    const game = start(STATE, { cards: [...STARTERS, SECRET, drawn], collections: ['fx-oldies'], random: () => 0 });
    const moved = recordUndo(game, 'skip', 'p2', skip(game, 'p2'));
    expect(moved.undo).toHaveLength(1);

    [tvView(moved), playerView(moved, 'p1'), playerView(moved, 'p2')].forEach((view) => {
      expectNoSecret(view);
      const json = JSON.stringify(view);
      expect(json).not.toContain('snapshot');
      expect(json).not.toContain('drawn');
      expect(json).not.toContain(drawn.title);
    });
  });
});
