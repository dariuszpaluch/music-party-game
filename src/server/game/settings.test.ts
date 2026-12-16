import { restart } from "./ending";
import { joinLobby } from "./lobby";
import { setSettings, timerMs } from "./settings";
import { gameSchema, newGame, type Card, type GameState } from "./state";
import { finishSteal, startSteal } from "./steal";
import { lockIn, next, start } from "./turn";

const AT = "2026-12-07T18:00:00.000Z";
const NOW = 1_000_000;
const FIRST = () => 0;

const card = (n: number, year: number): Card => ({
  trackId: `t-${n}`,
  title: `S${n}`,
  artist: `A${n}`,
  year,
});
const DECK = [
  card(1, 1980),
  card(2, 1970),
  card(3, 2000),
  card(4, 1990),
  card(5, 1960),
  card(6, 2010),
];

/** Kasia (p1), Ola (p2) and Tomek (p3) with 2 tokens each; p2 plays first. */
const playing = (lobby: GameState = newGame()): GameState => {
  const joined = ["Kasia", "Ola", "Tomek"].reduce((state, name, i) => {
    const result = joinLobby(state, {
      name,
      id: `p${i + 1}`,
      token: `t${i + 1}`,
      joinedAt: AT,
    });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, lobby);
  return start(joined, { cards: DECK, editions: [], random: FIRST });
};

describe("game settings", () => {
  it("start with the default times and the typed answer", () => {
    const game = newGame();
    expect(game.settings).toEqual({
      times: {
        gapPick: 60,
        titleVoice: 10,
        titleType: 20,
        steal: 10,
        thiefPick: 10,
        autoNext: 20,
      },
      answerMode: "type",
      songStart: 30,
    });
    expect(timerMs(game, "gapPick")).toBe(60_000);
    expect(timerMs(game, "autoNext")).toBe(20_000);
  });

  it("read a game saved before the settings existed with the defaults", () => {
    const old: Partial<GameState> = newGame();
    delete old.settings;
    expect(gameSchema.parse(old).settings).toEqual(newGame().settings);
  });

  it("read a game saved with the old single `title` clock with both title clocks at their defaults", () => {
    const saved = {
      ...newGame(),
      settings: {
        times: { gapPick: 90, title: 45 },
        answerMode: "voice",
        songStart: 0,
      },
    };
    expect(gameSchema.parse(saved).settings).toEqual({
      times: {
        gapPick: 90,
        titleVoice: 10,
        titleType: 20,
        steal: 10,
        thiefPick: 10,
        autoNext: 20,
      },
      answerMode: "voice",
      songStart: 0,
    });
  });

  it("change only the given times, the answer mode and the song start, in the lobby and during a game", () => {
    const lobby = setSettings(newGame(), {
      times: { titleType: 30 },
      answerMode: "voice",
    });
    expect(lobby.settings).toEqual({
      times: {
        gapPick: 60,
        titleVoice: 10,
        titleType: 30,
        steal: 10,
        thiefPick: 10,
        autoNext: 20,
      },
      answerMode: "voice",
      songStart: 30,
    });
    expect(setSettings(lobby, { songStart: 0 }).settings).toEqual({
      ...lobby.settings,
      songStart: 0,
    });
    expect(
      setSettings(playing(), { times: { gapPick: 90 } }).settings.times.gapPick,
    ).toBe(90);
  });

  it("stay after the game ends and the host plays again", () => {
    const changed = setSettings(playing(), { times: { steal: 25 } });
    expect(restart(changed).settings.times.steal).toBe(25);
  });

  it("give the steal window its time; a change during the window applies from the next window", () => {
    const open = startSteal(
      lockIn(setSettings(playing(), { times: { steal: 15 } }), "p2", 1),
      NOW,
    );
    expect(open.table!.turn).toMatchObject({
      step: "stealing",
      stealMs: 15_000,
      stealEndsAt: NOW + 15_000,
    });

    const changed = setSettings(open, { times: { steal: 40 } });
    // The running window keeps its deadline
    expect(changed.table!.turn).toMatchObject({
      stealMs: 15_000,
      stealEndsAt: NOW + 15_000,
    });
    expect(finishSteal(changed, NOW + 15_000).table!.turn.step).toBe(
      "revealed",
    );

    // p3 plays next: the new time
    const later = NOW + 60_000;
    const nextWindow = startSteal(
      lockIn(next(finishSteal(changed, NOW + 15_000)), "p3", 0),
      later,
    );
    expect(nextWindow.table!.turn).toMatchObject({
      step: "stealing",
      stealMs: 40_000,
      stealEndsAt: later + 40_000,
    });
  });
});
