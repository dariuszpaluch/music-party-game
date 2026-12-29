import { STEAL_SHOWN_MS } from '../../shared/game';
import { KvStore } from '../core';
import { createFakeMusic, type FakeCall, type FakeMusic } from '../music/fakeMusic';
import { createMusicSettings } from '../music/musicSettings';
import { createSpeaker } from '../music/speaker';
import { createHub } from '../realtime/hub';
import { card, lobby, runningGame, withPlayer, startedGame } from '../testing/gameFixtures';
import { settleGame } from './clock';
import { endGame, setTarget } from './ending';
import { createChangeGame, createGameDocument, type GameDocument } from './gameStore';
import { setPaused } from './hostActions';
import { playMove, type MoveInput } from './move';
import { withMusic, type MusicRequest } from './musicEffect';
import { removePlayer } from './removal';
import { setSettings } from './settings';
import type { GameState } from './state';
import { turnStepOf, playingGame } from './table';
import { createTurnEffects } from './turnEffects';
import { undoLast } from './undo';

const NOW = 1_000_000;
const LATER = NOW + 10_000_000;
const SALON = { id: 'sonos-salon', name: 'Sonos Salon' };
const QUIET = 35;
const REVEAL = 70;
const wrong = { title: 'nope', artist: 'nope' };

const kasiaAndOla = (): GameState => lobby('Kasia', 'Ola');
const startGame = (state: GameState): GameState =>
  runningGame(state, [card(1, 1980), card(2, 1970), card(3, 1990), card(4, 1960), card(5, 2000), card(6, 1950)]);
const move =
  (input: MoveInput, nowMs = NOW) =>
  (state: GameState) =>
    settleGame(playMove(state, input, nowMs), nowMs);
const onTurn =
  (input: (turnId: string) => MoveInput) =>
  (state: GameState): GameState =>
    move(input(startedGame(state).table.turn.id))(state);

const noDeck = (state: GameState): GameState => {
  const started = playingGame(state);

  return { ...started, table: { ...started.table, deck: [], upcoming: [] } };
};

const placing = (): GameState => settleGame(startGame(kasiaAndOla()), NOW);
const asking = (): GameState => move({ kind: 'confirm', playerId: 'p2', position: 1, by: 'player' })(placing());
const typing = (): GameState => move({ kind: 'ask', playerId: 'p2', knows: true })(asking());
const answer = (): MoveInput => ({
  kind: 'answer',
  playerId: 'p2',
  position: 1,
  answer: wrong,
  by: 'player',
});
const windowOpen = (): GameState => move(answer())(typing());
const claimed = (): GameState => move({ kind: 'claim-steal', playerId: 'p1', by: 'player' })(windowOpen());
const confirmedSteal = move({ kind: 'steal', playerId: 'p1', position: 0, by: 'player' });
const revealed = (): GameState => move({ kind: 'pass', playerId: 'p1' })(windowOpen());
const judged = (): GameState => onTurn((turnId) => ({ kind: 'verdict', accepted: false, turnId }))(revealed());
const ended = (): GameState => move({ kind: 'next' })(noDeck(judged()));
const undo = (state: GameState): GameState => undoLast(state, NOW);
const paused = (): GameState => setPaused(placing(), true, NOW);

const quietPlay = (after: GameState): FakeCall[] => [
  { action: 'setVolume', deviceId: SALON.id, percent: QUIET },
  {
    action: 'play',
    deviceId: SALON.id,
    trackUri: `spotify:track:${startedGame(after).table.turn.card.songId}`,
    positionMs: 30_000,
  },
];
const revealPlay = (after: GameState): FakeCall[] => [
  { action: 'setVolume', deviceId: SALON.id, percent: REVEAL },
  {
    action: 'play',
    deviceId: SALON.id,
    trackUri: `spotify:track:${startedGame(after).table.turn.card.songId}`,
    positionMs: 30_000,
  },
  { action: 'setVolume', deviceId: SALON.id, percent: REVEAL },
];
const reveal: FakeCall[] = [{ action: 'setVolume', deviceId: SALON.id, percent: REVEAL }];
const level: FakeCall[] = [{ action: 'setVolume', deviceId: SALON.id, percent: QUIET }];
const pause: FakeCall[] = [{ action: 'pause', deviceId: SALON.id }];
const BACKGROUND_SONG = 'song-9';
const background: FakeCall[] = [
  ...pause,
  { action: 'setVolume', deviceId: SALON.id, percent: QUIET },
  { action: 'play', deviceId: SALON.id, trackUri: `spotify:track:${BACKGROUND_SONG}`, positionMs: 0 },
];
const resume: FakeCall[] = [{ action: 'resume', deviceId: SALON.id }];
const none: FakeCall[] = [];

type Row = [
  name: string,
  before: () => GameState,
  change: (state: GameState) => GameState,
  calls: FakeCall[] | ((after: GameState) => FakeCall[]),
  request?: MusicRequest,
];

const ROWS: Row[] = [
  ['start', kasiaAndOla, startGame, quietPlay],
  ['Target in the lobby', kasiaAndOla, (state) => setTarget(state, 8), none],
  ['settings', placing, (state) => setSettings(state, { songStart: 40 }), none],
  ['Selection', placing, move({ kind: 'select', playerId: 'p2', position: 1 }), none],
  ['Confirmed selection', placing, move({ kind: 'confirm', playerId: 'p2', position: 1, by: 'player' }), none],
  ['ask: yes', asking, move({ kind: 'ask', playerId: 'p2', knows: true }), none],
  ['ask: no, the Steal window opens', asking, move({ kind: 'ask', playerId: 'p2', knows: false }), none],
  [
    'ask: no, nobody can steal',
    () => withPlayer(asking(), 'p1', { tokens: 0 }),
    move({ kind: 'ask', playerId: 'p2', knows: false }),
    reveal,
  ],
  ['Answer, the Steal window opens', typing, move(answer()), none],
  ['Answer, nobody can steal', () => withPlayer(typing(), 'p1', { tokens: 0 }), move(answer()), reveal],
  ['claim a Steal', windowOpen, move({ kind: 'claim-steal', playerId: 'p1', by: 'player' }), none],
  ['a tap of the Thief', claimed, move({ kind: 'select-steal', playerId: 'p1', position: 0 }), none],
  ['Steal: the song stays quiet while the TV shows it', claimed, confirmedSteal, none],
  [
    'the end of the 5 s after a Steal',
    () => confirmedSteal(claimed()),
    move({ kind: 'clock-end' }, NOW + STEAL_SHOWN_MS),
    reveal,
  ],
  ['pass, the last one', windowOpen, move({ kind: 'pass', playerId: 'p1' }), reveal],
  ['the host closes the Steal window', windowOpen, onTurn((turnId) => ({ kind: 'reveal', turnId })), reveal],
  ['verdict', revealed, onTurn((turnId) => ({ kind: 'verdict', accepted: true, turnId })), none],
  ['Next', judged, move({ kind: 'next' }), quietPlay],
  ['Next, the last card ends the game', () => noDeck(judged()), move({ kind: 'next' }), background],
  ['Next of a Turn that is over', placing, move({ kind: 'next', turnId: 'old' }), none],
  ['stop the Auto-advance', judged, onTurn((turnId) => ({ kind: 'stop-auto-advance', turnId })), none],
  ['Skip', placing, move({ kind: 'skip', playerId: 'p2' }), quietPlay],
  [
    'Trade',
    () => withPlayer(placing(), 'p1', { tokens: 3 }),
    move({ kind: 'trade', playerId: 'p1', by: 'player' }),
    none,
  ],
  ['Omit song', placing, onTurn((turnId) => ({ kind: 'omit-song', turnId })), quietPlay],
  ['Omit song in the Steal window', windowOpen, onTurn((turnId) => ({ kind: 'omit-song', turnId })), quietPlay],
  ['Omit song after the reveal', judged, onTurn((turnId) => ({ kind: 'omit-song', turnId })), quietPlay],
  ['clock: the Selection ends', placing, move({ kind: 'clock-end' }, LATER), reveal],
  ['clock: the Answer step ends, the Steal window opens', typing, move({ kind: 'clock-end' }, LATER), none],
  ['clock: the Steal window ends', windowOpen, move({ kind: 'clock-end' }, LATER), reveal],
  ['clock: the Auto-advance ends', judged, move({ kind: 'clock-end' }, LATER), quietPlay],
  ['clock: nothing is due', placing, move({ kind: 'clock-end' }), none],
  ['Pause', placing, (state) => setPaused(state, true, NOW), pause],
  ['resume', paused, (state) => setPaused(state, false, NOW), resume],
  ['Resume of the host, of a paused game', paused, (state) => setPaused(state, false, NOW), resume, 'resume'],
  [
    'Resume of the host, of a running game: the speaker may be paused outside the game',
    placing,
    (state) => setPaused(state, false, NOW),
    resume,
    'resume',
  ],
  ['Pause of a game that is paused: no second pause', paused, (state) => setPaused(state, true, NOW), none],
  ['End game', placing, endGame, background],
  ['End game after the end', ended, endGame, none],
  ['Undo of Next', () => move({ kind: 'next' })(judged()), undo, revealPlay],
  ['Undo of a Skip', () => move({ kind: 'skip', playerId: 'p2' })(placing()), undo, quietPlay],
  ['Undo of the last pass, back to the Steal window', revealed, undo, level],
  ['Undo of a Steal', () => confirmedSteal(claimed()), undo, none],
  ['Undo of a claim', claimed, undo, none],
  ['Undo of a verdict: the Reveal volume is not set again', judged, undo, none],
  ['Undo of the Next that ended the game', ended, undo, revealPlay],
  ['removal of a player who is not on turn', placing, (state) => removePlayer(state, 'p1'), none],
  [
    'Trade that spends the last Token for a Steal',
    () => withPlayer(windowOpen(), 'p1', { tokens: 3 }),
    move({ kind: 'trade', playerId: 'p1', by: 'player' }),
    reveal,
  ],
  [
    'Undo of that Trade, back to the Steal window',
    () => move({ kind: 'trade', playerId: 'p1', by: 'player' })(withPlayer(windowOpen(), 'p1', { tokens: 3 })),
    undo,
    level,
  ],
  ['removal of the last player who can steal', windowOpen, (state) => removePlayer(state, 'p1'), reveal],
  [
    'Resume after the removal of the last player who can steal',
    () => removePlayer(setPaused(windowOpen(), true, NOW), 'p1'),
    (state) => setPaused(state, false, NOW),
    [...resume, ...reveal],
    'resume',
  ],
  ['removal of the active player', placing, (state) => removePlayer(state, 'p2'), quietPlay],
  ['removal of the last player', () => removePlayer(placing(), 'p1'), (state) => removePlayer(state, 'p2'), pause],
  [
    'removal of the active player with no card left',
    () => noDeck(placing()),
    (state) => removePlayer(state, 'p2'),
    background,
  ],
];

describe('music effect of a change (fake speaker)', () => {
  let store: KvStore;
  let game: GameDocument;
  let music: FakeMusic;

  beforeEach(async () => {
    store = new KvStore(':memory:');
    game = createGameDocument(store);
    music = createFakeMusic();
    await music.completeLogin('c', 'r');
  });
  afterEach(() => store.close());

  it.each(ROWS)('%s', async (...[, before, change, calls, request]: Row) => {
    const changeGame = createChangeGame(game, createHub());
    const settings = createMusicSettings(store);
    await settings.set({ speaker: SALON, revealVolume: REVEAL, quietVolume: QUIET });
    const speaker = createSpeaker({
      music,
      settings,
      turnStep: async () => turnStepOf(await game.get()),
      backgroundSongs: async () => [{ spotifyId: BACKGROUND_SONG }],
      random: () => 0,
      canPlayBackground: () => true,
    });
    const effects = createTurnEffects({
      game,
      changeGame,
      speaker,
      covers: { load: async () => null, isGone: () => false, drop: () => undefined },
      onSongPlay: () => undefined,
    });
    const saved = before();
    await game.set(saved.phase === 'playing' ? { ...saved, table: { ...saved.table, paused: false } } : saved);
    await effects.replaySong();
    music.calls.length = 0;
    await game.set(saved);

    const { after } = await withMusic(changeGame, effects)((state) => settleGame(change(state), NOW), request);

    expect(music.calls).toEqual(typeof calls === 'function' ? calls(after) : calls);
  });
});
