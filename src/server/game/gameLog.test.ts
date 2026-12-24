import { card, lobby, runningGame } from '../testing/gameFixtures';
import { describeChange } from './gameLog';
import { setProblem } from './musicResults';
import { next } from './nextTurn';
import { start } from './startGame';
import { newGame } from './state';
import { giveAnswer, confirmSelection, reveal } from './turn';

const DECK = [card(1, 1977), card(2, 1983), card(3, 1992), card(4, 2018), card(5, 1990)];

describe('describeChange', () => {
  const joined = lobby('Kasia', 'Ola');
  const started = runningGame(joined, DECK);
  const turn = started.table.turn;
  const active = started.players.find(({ id }) => id === turn.playerId)!.name;

  it('logs a join and a removal', () => {
    expect(describeChange({ prev: newGame(), next: lobby('Kasia') })).toEqual(['player joined: Kasia']);
    expect(describeChange({ prev: joined, next: { ...joined, players: joined.players.slice(1) } })).toEqual([
      'player removed: Kasia',
    ]);
  });

  it('logs only the Spotify id of a card with data from Spotify, so the log keeps no Spotify data', () => {
    const fromSpotify = start(joined, {
      cards: DECK.map((c) => ({ ...c, spotify: true })),
      collections: ['x'],
      random: () => 0,
    });
    const [, round] = describeChange({ prev: joined, next: fromSpotify });
    expect(round).toBe(`round 1: ${active} places song ${fromSpotify.table.turn.card.spotifyId}`);
    expect(round).not.toContain('Song');
  });

  it('logs the start with the first turn and its song', () => {
    expect(describeChange({ prev: joined, next: started })).toEqual([
      `game started: 2 players, ${started.table.target} cards to win`,
      `round 1: ${active} places "${turn.card.title}" - ${turn.card.artist} (${turn.card.year})`,
    ]);
  });

  it('logs the Confirmed selection, the Answer, the reveal and the next turn', () => {
    const confirmed = confirmSelection(started, turn.playerId, 1);
    const revealed = reveal(giveAnswer(confirmed, turn.playerId, 1));
    const outcome = revealed.table.turn.step === 'revealed' && revealed.table.turn.outcome;
    expect(describeChange({ prev: started, next: confirmed })).toEqual([`${active} confirmed position 1`]);
    expect(describeChange({ prev: confirmed, next: revealed })).toEqual([
      `${active} gave the answer at position 1`,
      `reveal: ${outcome}`,
    ]);
    expect(describeChange({ prev: revealed, next: next(revealed) })[0]).toMatch(/^round \d+: .+ places "Song \d+"/);
  });

  it('logs a music problem and its end', () => {
    const failing = setProblem(started, turn.card.spotifyId, 'speaker-offline');
    expect(describeChange({ prev: started, next: failing })).toEqual(['music problem: speaker-offline']);
    expect(describeChange({ prev: failing, next: setProblem(failing, turn.card.spotifyId, null) })).toEqual([
      'music problem cleared',
    ]);
  });

  it('logs nothing for a change nobody needs to see', () => {
    expect(describeChange({ prev: started, next: { ...started, target: 99 } })).toEqual([]);
  });
});
