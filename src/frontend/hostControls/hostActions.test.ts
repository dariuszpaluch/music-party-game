import type { HOST_MOVE_ADDRESSES } from '../../shared/moves';
import { createHostSender, type HostAction, type NoTurnAction, type PhoneHostAction } from './hostActions';

const tv = createHostSender<HostAction>({ base: '/api/host', headers: {} });
const phoneHost = createHostSender<PhoneHostAction>({
  base: '/api/player/phone-host',
  headers: { 'X-Player-Key': 'key-1' },
});

let fetchMock: jest.Mock;
beforeEach(() => {
  fetchMock = jest.fn().mockResolvedValue({ ok: true });
  Object.assign(globalThis, { fetch: fetchMock });
});

const sentTo = (): [string, unknown] => {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

  return [url, JSON.parse(String(init.body))];
};

describe('the host sender', () => {
  it.each<[HostAction, string, object]>([
    [{ name: 'next' }, '/api/host/game/next', { turnId: 't7' }],
    [{ name: 'stopAutoAdvance' }, '/api/host/game/stop-auto-advance', { turnId: 't7' }],
    [{ name: 'omitSong' }, '/api/host/game/omit-song', { turnId: 't7' }],
    [{ name: 'repeatTurn' }, '/api/host/game/repeat-turn', { turnId: 't7' }],
    [{ name: 'verdict', accepted: true }, '/api/host/game/verdict', { accepted: true, turnId: 't7' }],
    [{ name: 'hostConfirm', position: 2 }, '/api/host/game/host-play/confirm', { position: 2, turnId: 't7' }],
    [
      { name: 'hostAnswer', position: 1, title: 'Hey Jude', artist: '', mode: 'voice' },
      '/api/host/game/host-play/answer',
      { position: 1, title: 'Hey Jude', artist: '', mode: 'voice', turnId: 't7' },
    ],
    [
      { name: 'hostClaimSteal', playerId: 'p2' },
      '/api/host/game/host-play/steal/claim',
      { playerId: 'p2', turnId: 't7' },
    ],
    [
      { name: 'hostConfirmSteal', playerId: 'p2', position: 0 },
      '/api/host/game/host-play/steal',
      { playerId: 'p2', position: 0, turnId: 't7' },
    ],
    [{ name: 'hostCloseStealWindow' }, '/api/host/game/host-play/end-steal', { turnId: 't7' }],
  ])('adds the Turn to %j', async (action, url, body) => {
    await tv.send(action, 't7');

    expect(sentTo()).toEqual([url, body]);
  });

  it.each<[HostAction, string, object]>([
    [{ name: 'hostTrade', playerId: 'p2' }, '/api/host/game/host-play/trade', { playerId: 'p2' }],
    [{ name: 'pause' }, '/api/host/game/pause', {}],
    [{ name: 'resume' }, '/api/host/game/resume', {}],
    [{ name: 'seek' }, '/api/host/game/seek', {}],
    [{ name: 'retry' }, '/api/host/game/retry', {}],
    [{ name: 'undo', move: 'trade', depth: 1 }, '/api/host/game/undo', { move: 'trade', depth: 1 }],
  ])('sends %j with no Turn, also in a game', async (action, url, body) => {
    await tv.send(action, 't7');

    expect(sentTo()).toEqual([url, body]);
  });

  it.each<[NoTurnAction, string, object]>([
    [{ name: 'start' }, '/api/host/game/start', {}],
    [{ name: 'endGame' }, '/api/host/game/end-game', {}],
    [{ name: 'replaySong' }, '/api/host/game/replay-song', {}],
    [{ name: 'target', target: 12 }, '/api/host/game/target', { target: 12 }],
    [{ name: 'settings', answerMode: 'voice' }, '/api/host/game/settings', { answerMode: 'voice' }],
    [{ name: 'settings', times: { steal: 15 } }, '/api/host/game/settings', { times: { steal: 15 } }],
  ])('sends %j outside a game', async (action, url, body) => {
    await tv.send(action);

    expect(sentTo()).toEqual([url, body]);
  });

  it('gives the refusal code of the server', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'stale-turn' }) });

    await expect(tv.send({ name: 'next' }, 't7')).resolves.toBe('stale-turn');
  });

  it('has types that reject a wrong name, field or address of a Move, and a Move that the Phone host may not send', () => {
    // @ts-expect-error a wrong name
    const wrongName: HostAction = { name: 'omitSnog' };
    // @ts-expect-error a wrong field
    const wrongField: HostAction = { name: 'verdict', acepted: true };
    // @ts-expect-error a field of another Move
    const extraField: HostAction = { name: 'repeatTurn', position: 1 };
    // @ts-expect-error a wrong address
    const wrongAddress: (typeof HOST_MOVE_ADDRESSES)['next'] = '/game/nxt';
    // @ts-expect-error a Move of the TV only
    const tvOnly: PhoneHostAction = { name: 'stopAutoAdvance' };
    // @ts-expect-error the start is only for the TV
    const start: PhoneHostAction = { name: 'start' };
    // @ts-expect-error only the TV chooses the Phone host
    const choice: PhoneHostAction = { name: 'settings', phoneHost: 'p2' };

    expect([wrongName, wrongField, extraField, wrongAddress, tvOnly, start, choice]).toHaveLength(7);
  });

  it('sends a Move, a new player and a removal of the Phone host to its own address, with the Player key', async () => {
    await phoneHost.send({ name: 'next' }, 't7');
    await phoneHost.addPlayer('Babcia');
    await phoneHost.removePlayer('p/2');

    const json = { 'Content-Type': 'application/json', 'X-Player-Key': 'key-1' };
    expect(fetchMock.mock.calls).toEqual([
      ['/api/player/phone-host/game/next', { method: 'POST', headers: json, body: '{"turnId":"t7"}' }],
      ['/api/player/phone-host/players', { method: 'POST', headers: json, body: '{"name":"Babcia"}' }],
      ['/api/player/phone-host/players/p%2F2', { method: 'DELETE', headers: { 'X-Player-Key': 'key-1' } }],
    ]);
  });

  it.each<[string, unknown, string | null, string | null]>([
    ['a known code', { ok: false, json: async () => ({ error: 'name-taken' }) }, 'name-taken', 'failed'],
    ['a code of the game', { ok: false, json: async () => ({ error: 'no-player' }) }, 'failed', 'no-player'],
    ['an answer with no JSON', { ok: false, json: () => Promise.reject(new Error('html')) }, 'failed', 'failed'],
    ['a success', { ok: true }, null, null],
  ])('reads %s for a new player and for a removal', async (_name, answer, added, removed) => {
    fetchMock.mockResolvedValue(answer);

    expect([await tv.addPlayer('Ola'), await tv.removePlayer('p2')]).toEqual([added, removed]);
  });

  it('gives `failed` when offline', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));

    expect([await tv.addPlayer('Ola'), await tv.removePlayer('p2'), await tv.send({ name: 'pause' })]).toEqual([
      'failed',
      'failed',
      'failed',
    ]);
  });
});
