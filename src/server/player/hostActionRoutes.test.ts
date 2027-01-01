import { HOST_ACTIONS, type HostActionRow } from '../../shared/hostActions';
import { startTestParty, type TestParty } from '../testing/testParty';

const HOST_KEY = 'party-key';
const TV = 'the TV only';
const BOTH = 'the TV and the Phone host';

const SENDERS = {
  'POST /game/next': BOTH,
  'POST /game/verdict': BOTH,
  'POST /game/omit-song': BOTH,
  'POST /game/pause': BOTH,
  'POST /game/resume': BOTH,
  'POST /game/undo': BOTH,
  'POST /game/settings': BOTH,
  'POST /game/end-game': BOTH,
  'POST /players': BOTH,
  'DELETE /players/:playerId': BOTH,
  'GET /music': BOTH,
  'POST /music/speaker': BOTH,
  'POST /music/reveal-volume': BOTH,
  'POST /music/quiet-volume': BOTH,
  'GET /collections': BOTH,
  'POST /collections': BOTH,
  'POST /game/target': BOTH,
  'POST /game/stop-auto-advance': TV,
  'POST /game/host-play/confirm': TV,
  'POST /game/host-play/answer': TV,
  'POST /game/host-play/steal/claim': TV,
  'POST /game/host-play/steal': TV,
  'POST /game/host-play/end-steal': TV,
  'POST /game/host-play/trade': TV,
  'POST /game/start-intro': BOTH,
  'POST /game/stop-intro': BOTH,
  'POST /game/start': BOTH,
  'POST /game/replay-song': TV,
  'POST /game/seek': TV,
  'POST /game/retry': TV,
};
const ROUTES = Object.keys(SENDERS);

describe('the list of host actions', () => {
  it('has every action of the table', () => {
    const rows: HostActionRow[] = Object.values(HOST_ACTIONS);
    const inTable = rows.map(({ method = 'post', address }) => `${method.toUpperCase()} ${address}`);

    expect(new Set(inTable)).toEqual(new Set(ROUTES));
  });
});

describe('who may send each host action', () => {
  let party: TestParty;
  afterEach(() => party.stop());

  const statusOf = async (route: string, prefix: string, headers: Record<string, string> = {}): Promise<number> => {
    const [method, address] = route.split(' ');
    const res = await fetch(`${party.url}/api${prefix}${address.replace(':playerId', 'nobody')}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: method === 'POST' ? '{}' : undefined,
    });

    return res.status;
  };

  const statusesOf = async (prefix: string, headers?: Record<string, string>): Promise<Record<string, number>> => {
    const statuses: Record<string, number> = {};

    for (const route of ROUTES) {
      statuses[route] = await statusOf(route, prefix, headers);
    }

    return statuses;
  };

  it('opens each route only to the senders of the list written by hand, so a wrong sender in the table fails', async () => {
    party = await startTestParty();
    const [kasia] = await party.startGame({ players: ['Kasia', 'Ola'] });
    await party.send('/api/host/game/settings', { phoneHost: kasia.playerId });

    const asPhoneHost = await statusesOf('/player/phone-host', { 'X-Player-Key': kasia.playerKey });
    const asTv = await statusesOf('/host');

    const senders = ROUTES.map((route) => {
      const open = [asTv[route] !== 404 && 'the TV', asPhoneHost[route] !== 404 && 'the Phone host'].filter(Boolean);

      return [route, open.length === 1 ? `${open[0]} only` : open.join(' and ')];
    });
    expect(Object.fromEntries(senders)).toEqual(SENDERS);
  });

  it('wants the host key from the TV on every route, also with the Player key', async () => {
    party = await startTestParty({ hostKey: HOST_KEY });
    const kasia = await party.join('Kasia');

    const statuses = await statusesOf('/host', { 'X-Player-Key': kasia.playerKey });

    expect(statuses).toEqual(Object.fromEntries(ROUTES.map((route) => [route, 401])));
  });
});
