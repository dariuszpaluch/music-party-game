import { createMusicBrainz, userAgentOf } from './musicBrainz';

const answer = (status: number, body: unknown = {}, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

const HIT = {
  recordings: [
    {
      id: 'r1',
      score: 100,
      title: 'Bad, Bad Leroy Brown',
      'first-release-date': '1973-04-01',
      'artist-credit': [{ name: 'Jim Croce', joinphrase: '' }],
    },
    { id: 'r2', score: 80, title: 'No date', 'artist-credit': [{ name: 'A', joinphrase: ' & ' }, { name: 'B' }] },
  ],
};

describe('userAgentOf', () => {
  it('names the app and the contact, the project URL when none is given', () => {
    expect(userAgentOf('me@example.com')).toBe('MusicParty/1.0 ( me@example.com )');
    const project = 'MusicParty/1.0 ( https://github.com/dariuszpaluch/music-party-game )';
    expect(userAgentOf(undefined)).toBe(project);
    expect(userAgentOf('  ')).toBe(project);
  });
});

describe('createMusicBrainz', () => {
  const setup = (answers: Response[]) => {
    const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>();
    answers.forEach((res) => fetchMock.mockResolvedValueOnce(res));
    const sleeps: number[] = [];
    let time = 0;
    const client = createMusicBrainz({
      contact: undefined,
      fetch: fetchMock,
      sleep: async (ms) => void (sleeps.push(ms), (time += ms)),
      now: () => time,
    });

    return { client, fetchMock, sleeps };
  };

  it('searches by title and artist, sends the User-Agent and reads year and artist credit', async () => {
    const { client, fetchMock } = setup([answer(200, HIT)]);
    const found = await client.searchRecordings('Bad, Bad Leroy Brown', 'Jim Croce');
    const [url, init] = fetchMock.mock.calls[0];
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe('https://musicbrainz.org/ws/2/recording');
    expect(parsed.searchParams.get('fmt')).toBe('json');
    expect(parsed.searchParams.get('query')).toBe('recording:"bad bad leroy brown" AND artist:"jim croce"');
    expect((init.headers as Record<string, string>)['User-Agent']).toBe(
      'MusicParty/1.0 ( https://github.com/dariuszpaluch/music-party-game )',
    );
    expect(found).toEqual([
      { title: 'Bad, Bad Leroy Brown', artist: 'Jim Croce', score: 100, year: 1973 },
      { title: 'No date', artist: 'A & B', score: 80, year: undefined },
    ]);
  });

  it('waits so that two requests are at least one second apart', async () => {
    const { client, sleeps } = setup([answer(200, HIT), answer(200, HIT)]);
    await client.searchRecordings('a', 'b');
    await client.searchRecordings('c', 'd');
    expect(sleeps.reduce((sum, ms) => sum + ms, 0)).toBeGreaterThanOrEqual(1000);
  });

  it('backs off and retries on 503, then gives up with an error', async () => {
    const ok = setup([answer(503), answer(503), answer(200, HIT)]);
    await expect(ok.client.searchRecordings('a', 'b')).resolves.toHaveLength(2);
    expect(ok.fetchMock).toHaveBeenCalledTimes(3);

    const bad = setup(Array.from({ length: 21 }, () => answer(503)));
    await expect(bad.client.searchRecordings('a', 'b')).rejects.toThrow('503');
    expect(bad.fetchMock).toHaveBeenCalledTimes(21);
  });

  it.each([
    ['1', 1_100],
    ['5', 5_000],
    ['3600', 60_000],
    ['Wed, 21 Oct 2026 07:28:00 GMT', 1_100],
  ])('waits as long as MusicBrainz asks, from 1.1 s to a minute: %s', async (retryAfter, waited) => {
    const { client, sleeps } = setup([answer(503, {}, { 'Retry-After': retryAfter }), answer(200, HIT)]);
    const onRetry = jest.fn();
    await client.searchRecordings('a', 'b', { onRetry });
    expect(sleeps.reduce((sum, ms) => sum + ms, 0)).toBe(waited);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('fails at once on 503 when the caller cannot wait (a game)', async () => {
    const { client, fetchMock } = setup([answer(503), answer(200, HIT)]);
    await expect(client.searchRecordings('a', 'b', { retry: false })).rejects.toThrow('503');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fails at once on a server error status', async () => {
    const { client, fetchMock } = setup([answer(500)]);
    await expect(client.searchRecordings('a', 'b')).rejects.toThrow('500');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('finds nothing, without retries, when MusicBrainz refuses the query of one song (400)', async () => {
    const { client, fetchMock } = setup([answer(400)]);
    await expect(client.searchRecordings('a', 'b')).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fails at once when MusicBrainz refuses the app, not the query (403)', async () => {
    const { client, fetchMock } = setup([answer(403)]);
    await expect(client.searchRecordings('a', 'b')).rejects.toThrow('403');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fails when a 200 answer has an error and no list of recordings', async () => {
    const { client } = setup([answer(200, { error: 'The search server is busy' })]);
    await expect(client.searchRecordings('a', 'b')).rejects.toThrow('no recordings');
  });

  it('finds nothing when the list of recordings is empty', async () => {
    const { client } = setup([answer(200, { recordings: [] })]);
    await expect(client.searchRecordings('a', 'b')).resolves.toEqual([]);
  });

  it('finds nothing, without a request, when the cleaned title or artist is empty', async () => {
    const { client, fetchMock } = setup([]);
    await expect(client.searchRecordings('???', 'b')).resolves.toEqual([]);
    await expect(client.searchRecordings('a', '!!!')).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails with an error when a request hangs past the timeout', async () => {
    const hanging = (_url: string, { signal }: RequestInit): Promise<Response> =>
      new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));
    const client = createMusicBrainz({
      contact: undefined,
      fetch: hanging,
      sleep: async () => undefined,
      timeoutMs: 20,
    });
    await expect(client.searchRecordings('a', 'b')).rejects.toThrow();
  });
});
