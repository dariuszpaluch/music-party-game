import { sendPlayerAction, type PlayerAction } from './playerActions';

let fetchMock: jest.Mock;
beforeEach(() => {
  fetchMock = jest.fn().mockResolvedValue({ ok: true });
  Object.assign(globalThis, { fetch: fetchMock });
});

describe('sendPlayerAction', () => {
  it.each<[PlayerAction, string, object]>([
    [{ name: 'select', position: 2 }, '/api/player/select', { position: 2 }],
    [{ name: 'confirm', position: 1 }, '/api/player/confirm', { position: 1 }],
    [{ name: 'ask', knows: true }, '/api/player/ask', { knows: true }],
    [
      { name: 'answer', position: 0, title: 'Hey Jude', artist: 'The Beatles', mode: 'type' },
      '/api/player/answer',
      { position: 0, title: 'Hey Jude', artist: 'The Beatles', mode: 'type' },
    ],
    [{ name: 'claimSteal' }, '/api/player/steal/claim', {}],
    [{ name: 'pass' }, '/api/player/steal/pass', {}],
    [{ name: 'confirmSteal', position: 3 }, '/api/player/steal', { position: 3 }],
    [{ name: 'skip' }, '/api/player/skip', {}],
    [{ name: 'trade' }, '/api/player/trade', {}],
    [
      { name: 'verdict', accepted: true, turnId: 't-1' },
      '/api/player/phone-host/game/verdict',
      { accepted: true, turnId: 't-1' },
    ],
  ])('sends %j to its route with the Player key', async (action, url, body) => {
    await expect(sendPlayerAction('key-1', action)).resolves.toBeNull();

    expect(fetchMock).toHaveBeenCalledWith(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Player-Key': 'key-1' },
      body: JSON.stringify(body),
    });
  });

  it('gives the refusal code of the server', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'no-tokens' }) });

    await expect(sendPlayerAction('key-1', { name: 'skip' })).resolves.toBe('no-tokens');
  });
});
