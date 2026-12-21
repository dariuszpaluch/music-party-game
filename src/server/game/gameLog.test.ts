import { describeChange } from './gameLog';
import { joinLobby } from './lobby';
import { newGame, type Card, type GameState } from './state';
import { giveAnswer, next, confirmSelection, reveal, setProblem, start } from './turn';

const AT = '2026-12-07T18:00:00.000Z';
const FIRST = () => 0;

const card = (n: number, year: number): Card => ({
  spotifyId: `song-${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  year,
});
const DECK = [card(1, 1977), card(2, 1983), card(3, 1992), card(4, 2018), card(5, 1990)];

const join = (state: GameState, name: string): GameState => {
  const n = state.players.length + 1;
  const result = joinLobby(state, { name, id: `p${n}`, playerKey: `t${n}`, joinedAt: AT });

  if (!result.ok) {
    throw new Error(result.error);
  }

  return result.state;
};

describe('describeChange', () => {
  const lobby = join(join(newGame(), 'Kasia'), 'Ola');
  const started = start(lobby, { cards: DECK, collections: ['fx-oldies'], random: FIRST });
  const turn = started.table!.turn;
  const active = started.players.find(({ id }) => id === turn.playerId)!.name;

  it('logs a join and a removal', () => {
    expect(describeChange(newGame(), join(newGame(), 'Kasia'))).toEqual(['player joined: Kasia']);
    expect(describeChange(lobby, { ...lobby, players: lobby.players.slice(1) })).toEqual(['player removed: Kasia']);
  });

  it('logs only the Spotify id of a card with data from Spotify, so the log keeps no Spotify data', () => {
    const fromSpotify = start(lobby, {
      cards: DECK.map((c) => ({ ...c, spotify: true })),
      collections: ['x'],
      random: FIRST,
    });
    const [, round] = describeChange(lobby, fromSpotify);
    expect(round).toBe(`round 1: ${active} places song ${fromSpotify.table!.turn.card.spotifyId}`);
    expect(round).not.toContain('Song');
  });

  it('logs the start with the first turn and its song', () => {
    expect(describeChange(lobby, started)).toEqual([
      `game started: 2 players, ${started.table!.target} cards to win`,
      `round 1: ${active} places "${turn.card.title}" - ${turn.card.artist} (${turn.card.year})`,
    ]);
  });

  it('logs the Confirmed selection, the Answer, the reveal and the next turn', () => {
    const confirmed = confirmSelection(started, turn.playerId, 1);
    const revealed = reveal(giveAnswer(confirmed, turn.playerId, 1));
    expect(describeChange(started, confirmed)).toEqual([`${active} confirmed position 1`]);
    expect(describeChange(confirmed, revealed)).toEqual([
      `${active} gave the answer at position 1`,
      `reveal: ${revealed.table!.turn.outcome}`,
    ]);
    expect(describeChange(revealed, next(revealed))[0]).toMatch(/^round \d+: .+ places "Song \d+"/);
  });

  it('logs a music problem and its end', () => {
    const failing = setProblem(started, turn.card.spotifyId, 'speaker-offline');
    expect(describeChange(started, failing)).toEqual(['music problem: speaker-offline']);
    expect(describeChange(failing, setProblem(failing, turn.card.spotifyId, null))).toEqual(['music problem cleared']);
  });

  it('logs nothing for a change nobody needs to see', () => {
    expect(describeChange(started, { ...started, target: 99 })).toEqual([]);
  });
});
