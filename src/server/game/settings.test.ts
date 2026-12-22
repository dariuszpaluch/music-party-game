import { endGame } from './ending';
import { joinLobby } from './lobby';
import { setSettings, clockSettingMs } from './settings';
import { gameSchema, newGame, type Card, type GameState } from './state';
import { finishSteal, startSteal } from './steal';
import { giveAnswer, next, start } from './turn';

const AT = '2026-12-07T18:00:00.000Z';
const NOW = 1_000_000;
const FIRST = () => 0;

const card = (n: number, year: number): Card => ({ spotifyId: `t-${n}`, title: `S${n}`, artist: `A${n}`, year });
const DECK = [card(1, 1980), card(2, 1970), card(3, 2000), card(4, 1990), card(5, 1960), card(6, 2010)];

const playing = (lobby: GameState = newGame()): GameState => {
  const joined = ['Kasia', 'Ola', 'Tomek'].reduce((state, name, i) => {
    const result = joinLobby(state, { name, id: `p${i + 1}`, playerKey: `t${i + 1}`, joinedAt: AT });

    if (!result.ok) {
      throw new Error(result.error);
    }

    return result.state;
  }, lobby);

  return start(joined, { cards: DECK, collections: [], random: FIRST });
};

describe('game settings', () => {
  it('start with the default times and the typed answer', () => {
    const game = newGame();
    expect(game.settings).toEqual({
      times: { selection: 60, answerVoice: 10, answerType: 20, steal: 10, thiefSelection: 10, autoAdvance: 20 },
      answerMode: 'type',
      songStart: 30,
      phoneHost: null,
    });
    expect(clockSettingMs(game, 'selection')).toBe(60_000);
    expect(clockSettingMs(game, 'autoAdvance')).toBe(20_000);
  });

  it('read a game saved before the settings existed with the defaults', () => {
    const old: Partial<GameState> = newGame();
    delete old.settings;
    expect(gameSchema.parse(old).settings).toEqual(newGame().settings);
  });

  it('read a game saved with the old single `title` clock with both Answer step times at their defaults', () => {
    const saved = {
      ...newGame(),
      settings: { times: { selection: 90, title: 45 }, answerMode: 'voice', songStart: 0 },
    };
    expect(gameSchema.parse(saved).settings).toEqual({
      times: { selection: 90, answerVoice: 10, answerType: 20, steal: 10, thiefSelection: 10, autoAdvance: 20 },
      answerMode: 'voice',
      songStart: 0,
      phoneHost: null,
    });
  });

  it('change only the given times, the answer mode and the song start, in the lobby and during a game', () => {
    const lobby = setSettings(newGame(), { times: { answerType: 30 }, answerMode: 'voice' });
    expect(lobby.settings).toEqual({
      times: { selection: 60, answerVoice: 10, answerType: 30, steal: 10, thiefSelection: 10, autoAdvance: 20 },
      answerMode: 'voice',
      songStart: 30,
      phoneHost: null,
    });
    expect(setSettings(lobby, { songStart: 0 }).settings).toEqual({ ...lobby.settings, songStart: 0 });
    expect(setSettings(playing(), { times: { selection: 90 } }).settings.times.selection).toBe(90);
  });

  it('stay after the game ends and the host plays again', () => {
    const changed = setSettings(playing(), { times: { steal: 25 } });
    expect(endGame(changed).settings.times.steal).toBe(25);
  });

  it('give the steal window its time; a change during the window applies from the next window', () => {
    const open = startSteal(giveAnswer(setSettings(playing(), { times: { steal: 15 } }), 'p2', 1), NOW);
    expect(open.table!.turn).toMatchObject({ step: 'stealing', stealWindow: { ms: 15_000, endsAt: NOW + 15_000 } });

    const changed = setSettings(open, { times: { steal: 40 } });
    expect(changed.table!.turn).toMatchObject({ stealWindow: { ms: 15_000, endsAt: NOW + 15_000 } });
    expect(finishSteal(changed, NOW + 15_000).table!.turn.step).toBe('revealed');

    const later = NOW + 60_000;
    const nextWindow = startSteal(giveAnswer(next(finishSteal(changed, NOW + 15_000)), 'p3', 0), later);
    expect(nextWindow.table!.turn).toMatchObject({
      step: 'stealing',
      stealWindow: { ms: 40_000, endsAt: later + 40_000 },
    });
  });
});
