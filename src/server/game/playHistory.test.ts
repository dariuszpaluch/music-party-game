import { FAKE_UNAVAILABLE_TRACK } from '../music/fakeMusic';
import { startedGame } from '../testing/gameFixtures';
import { startTestParty, type TestParty } from '../testing/testParty';
import { drawnCards } from './cardsInPlay';

const GUESTS = { players: ['Kasia', 'Ola'], collections: ['fx-sunny'] };
const UNAVAILABLE_ID = FAKE_UNAVAILABLE_TRACK.replace('spotify:track:', '');

describe('two games in a row', () => {
  let party: TestParty;

  beforeEach(async () => {
    party = await startTestParty({ stealMs: 0 });
  });
  afterEach(() => party.stop());

  const drawnIds = async (): Promise<string[]> =>
    drawnCards(startedGame(await party.game())).map(({ spotifyId }) => spotifyId);
  const send = async (route: string, body?: unknown) => expect((await party.send(route, body)).status).toBe(204);

  it('the second game starts with Songs that were not in the first one', async () => {
    await party.startGame(GUESTS);
    await send('/api/host/game/repeat-turn', { turnId: (await party.tvView()).turnId });
    const first = await drawnIds();
    expect(first.length).toBeGreaterThanOrEqual(4);
    await send('/api/host/game/end-game');
    await send('/api/host/game/start');

    const second = (await drawnIds()).filter((spotifyId) => spotifyId !== UNAVAILABLE_ID);
    expect(second.filter((spotifyId) => first.includes(spotifyId))).toEqual([]);
  });

  it('saves nothing before the game ends', async () => {
    await party.startGame(GUESTS);
    expect(await party.store.get('playHistory')).toBeNull();
    const first = await drawnIds();
    await send('/api/host/game/end-game');

    expect((await party.store.get('playHistory'))?.value).toEqual({
      finishedGames: 1,
      lastGameOf: Object.fromEntries(first.map((spotifyId) => [spotifyId, 1])),
    });
  });
});
