import { startedGame } from '../testing/gameFixtures';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';
import { placementIsRight } from './timeline';

const WINDOW_MS = 600_000;

describe('host-play routes (a turn of a Phoneless player)', () => {
  let party: TestParty;

  beforeEach(async () => {
    party = await startTestParty({ stealMs: WINDOW_MS });
  });
  afterEach(() => party.stop());

  const turnId = async (): Promise<string> => (await party.tvView()).turnId ?? 'none';

  const started = async (phoneless: string[], phone: string[] = []) => {
    const joinedPlayers = await party.startGame({ players: phone, phoneless });
    const game = await party.game();
    const { turn } = startedGame(game).table;
    const timeline = game.players.find(({ id }) => id === turn.playerId)!.timeline;
    const right = [0, 1].find((position) => placementIsRight(timeline, position, turn.card.year))!;
    const other = game.players.find(({ id }) => id !== turn.playerId)!;

    return { joinedPlayers, activeId: turn.playerId, card: turn.card, right, otherId: other.id };
  };

  it('plays the four steps: position, answer, steal for a player and the reveal, with an undo for each', async () => {
    const { activeId, card, right, otherId } = await started(['Babcia', 'Dziadek', 'Ciocia']);
    const id = await turnId();

    expect((await party.send('/api/host/game/host-play/confirm', { turnId: id, position: right })).status).toBe(204);
    expect(startedGame(await party.game()).table.turn).toMatchObject({ step: 'placing', position: right });

    const body = { turnId: id, position: right, title: card.title, artist: card.artist };
    expect((await party.send('/api/host/game/host-play/answer', body)).status).toBe(204);
    expect(startedGame(await party.game()).table.turn.step).toBe('stealing');

    expect(
      await errorOf(await party.send('/api/host/game/host-play/steal/claim', { turnId: id, playerId: activeId })),
    ).toEqual({ status: 400, error: 'own-turn' });
    expect((await party.send('/api/host/game/host-play/steal/claim', { turnId: id, playerId: otherId })).status).toBe(
      204,
    );
    expect((await party.game()).players.find((p) => p.id === otherId)!.tokens).toBe(1);
    expect(await errorOf(await party.send('/api/host/game/host-play/end-steal', { turnId: id }))).toEqual({
      status: 400,
      error: 'not-stealing',
    });
    expect(
      (await party.send('/api/host/game/host-play/steal', { turnId: id, playerId: otherId, position: 1 - right }))
        .status,
    ).toBe(204);
    expect(startedGame(await party.game()).table.turn).toMatchObject({
      steals: [{ playerId: otherId, position: 1 - right }],
    });

    expect((await party.send('/api/host/game/host-play/end-steal', { turnId: id })).status).toBe(204);
    const revealed = await party.game();
    expect(revealed.table!.turn).toMatchObject({ step: 'revealed', outcome: 'right' });
    expect(revealed.players.find((p) => p.id === activeId)!.tokens).toBe(3);

    for (const [move, step] of [
      ['reveal', 'stealing'],
      ['steal', 'stealing'],
      ['steal', 'stealing'],
      ['answer', 'placing'],
    ] as const) {
      const { undo } = await party.tvView();
      expect(undo?.move).toBe(move);
      expect((await party.send('/api/host/game/undo', { move, depth: undo?.depth })).status).toBe(204);
      expect(startedGame(await party.game()).table.turn.step).toBe(step);
    }

    expect(startedGame(await party.game()).table.turn.position).toBe(right);
  });

  it('trades 3 tokens for a card for a Phoneless player only after the Reveal of their Turn, and undoes it', async () => {
    const { activeId, card, right } = await started(['Babcia', 'Dziadek', 'Ciocia']);
    const id = await turnId();
    expect(await errorOf(await party.send('/api/host/game/host-play/trade', { playerId: activeId }))).toEqual({
      status: 400,
      error: 'not-revealed',
    });
    const body = { turnId: id, position: right, title: card.title, artist: card.artist };
    await party.send('/api/host/game/host-play/answer', body);
    await party.send('/api/host/game/host-play/end-steal', { turnId: id });
    expect((await party.game()).players.find((p) => p.id === activeId)).toMatchObject({ tokens: 3 });

    expect((await party.send('/api/host/game/host-play/trade', { playerId: activeId })).status).toBe(204);
    const after = (await party.game()).players.find((p) => p.id === activeId)!;
    expect(after.tokens).toBe(0);
    expect(after.timeline).toHaveLength(3);

    expect((await party.send('/api/host/game/undo', { move: 'trade', depth: 3 })).status).toBe(204);
    expect((await party.game()).players.find((p) => p.id === activeId)).toMatchObject({ tokens: 3 });
  });

  it('lets a phone steal on the turn of a Phoneless player', async () => {
    const { joinedPlayers, activeId, card, right } = await started(['Babcia'], ['Kasia']);
    const [kasia] = joinedPlayers;
    const id = await turnId();
    expect((await party.game()).players.find((p) => p.id === activeId)!.phone).toBe(false);

    await party.send('/api/host/game/host-play/answer', {
      turnId: id,
      position: right,
      title: card.title,
      artist: card.artist,
    });
    expect((await party.send('/api/player/steal/claim', {}, kasia)).status).toBe(204);
    expect((await party.send('/api/player/steal', { position: 1 - right }, kasia)).status).toBe(204);
    expect(startedGame(await party.game()).table.turn).toMatchObject({
      steals: [{ playerId: joinedPlayers[0].playerId, position: 1 - right }],
    });
  });

  it('refuses a body with no turnId or no playerId', async () => {
    await started([], ['Kasia', 'Ola']);

    expect((await party.send('/api/host/game/host-play/confirm', { position: 0 })).status).toBe(400);
    expect((await party.send('/api/host/game/host-play/steal/claim', { turnId: await turnId() })).status).toBe(400);
    expect((await party.send('/api/host/game/host-play/trade', {})).status).toBe(400);
  });
});
