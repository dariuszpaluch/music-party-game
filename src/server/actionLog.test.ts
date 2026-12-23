import { actionLine } from './actionLog';
import { startTestParty, type TestParty } from './testing/testParty';

describe('actionLine', () => {
  it('names who did what, with the payload and the answer', () => {
    expect(
      actionLine({ who: 'Ola', method: 'POST', action: 'player/confirm', body: { position: 2 }, status: 204, ms: 3 }),
    ).toBe('Ola POST player/confirm {"position":2} -> 204 3ms');
    expect(
      actionLine({
        who: 'Ola',
        method: 'POST',
        action: 'player/answer',
        body: { position: 1, title: 'Wonderwall', artist: 'Oasis', mode: 'type' },
        status: 400,
        error: 'time-over',
        ms: 2,
      }),
    ).toBe(
      'Ola POST player/answer {"position":1,"title":"Wonderwall","artist":"Oasis","mode":"type"} -> 400 time-over 2ms',
    );
  });

  it('leaves out an empty body', () => {
    expect(actionLine({ who: 'host', method: 'POST', action: 'host/game/next', body: {}, status: 204, ms: 1 })).toBe(
      'host POST host/game/next -> 204 1ms',
    );
    expect(
      actionLine({ who: 'host', method: 'DELETE', action: 'host/players/p1', body: undefined, status: 204, ms: 1 }),
    ).toBe('host DELETE host/players/p1 -> 204 1ms');
  });

  it('logs only the keys of a song edit: its text may come from Spotify, which a deck must not keep', () => {
    expect(
      actionLine({
        who: 'host',
        method: 'PUT',
        action: 'host/songs/L01',
        body: { title: 'Wonderwall', artist: 'Oasis', year: 1995 },
        status: 204,
        ms: 1,
      }),
    ).toBe('host PUT host/songs/L01 {"keys":["title","artist","year"]} -> 204 1ms');
  });

  it('never writes a Player key, a host key, a secret or a login code, also deep in the body', () => {
    const line = actionLine({
      who: 'guest',
      method: 'POST',
      action: 'join',
      body: { name: 'Ola', playerKey: 'key-1', nested: { clientSecret: 's', code: 'c', key: 'k', accessToken: 't' } },
      status: 200,
      ms: 1,
    });
    expect(line).toBe('guest POST join {"name":"Ola","nested":{}} -> 200 1ms');
  });
});

describe('request log of the app', () => {
  let party: TestParty;
  let lines: string[];

  beforeEach(async () => {
    lines = [];
    party = await startTestParty({ log: (line) => lines.push(line) });
  });
  afterEach(() => party.stop());

  const lineOf = async (action: string): Promise<string> => {
    for (let tries = 0; tries < 50; tries += 1) {
      const line = lines.find((entry) => entry.includes(` POST ${action} `));

      if (line) {
        return line;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error(`no line for ${action}: ${lines.join('\n')}`);
  };

  it('logs the player, the host and a refusal, and never the Player key', async () => {
    const joinedPlayer = await party.join('Ola');
    await party.send('/api/player/select', { position: 0 }, joinedPlayer);
    await party.send('/api/host/game/next');

    expect(await lineOf('join')).toMatch(/^guest POST join \{"name":"Ola"\} -> 200 \d+ms$/);
    expect(await lineOf('player/select')).toMatch(
      /^Ola POST player\/select \{"position":0\} -> 400 not-playing \d+ms$/,
    );
    expect(await lineOf('host/game/next')).toMatch(/^host POST host\/game\/next -> 400 not-playing \d+ms$/);
    expect(lines.join('\n')).not.toContain(joinedPlayer.playerKey);
  });
});
