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

  it('asks again with no limit, with waits that grow from 1 s to a minute', async () => {
    const { client, fetchMock } = setup([...Array.from({ length: 30 }, () => answer(503)), answer(200, HIT)]);
    const waits: number[] = [];
    const onRetry = ({ waitMs }: { waitMs: number }): void => void waits.push(waitMs / 1_000);

    await expect(client.searchRecordings('a', 'b', { onRetry })).resolves.toHaveLength(2);

    expect(fetchMock).toHaveBeenCalledTimes(31);
    expect(waits.slice(0, 10)).toEqual([1, 1, 1, 2, 4, 8, 16, 32, 60, 60]);
    expect(waits.at(-1)).toBe(60);
  });

  it('obeys a wait longer than a minute that MusicBrainz asks for, also after many failures', async () => {
    const { client } = setup([
      ...Array.from({ length: 10 }, () => answer(503)),
      answer(503, {}, { 'Retry-After': '300' }),
      answer(503, {}, { 'Retry-After': '5' }),
      answer(200, HIT),
    ]);
    const waits: number[] = [];
    await client.searchRecordings('a', 'b', { onRetry: ({ waitMs }) => void waits.push(waitMs / 1_000) });
    expect(waits.slice(-3)).toEqual([60, 300, 60]);
  });

  it('a new search starts again with the short wait', async () => {
    const { client } = setup([
      ...Array.from({ length: 8 }, () => answer(503)),
      answer(200, HIT),
      answer(503),
      answer(200, HIT),
    ]);
    const onRetry = jest.fn();
    await client.searchRecordings('a', 'b');
    await client.searchRecordings('a', 'b', { onRetry });

    expect(onRetry.mock.calls).toEqual([[expect.objectContaining({ waitMs: 1_000 })]]);
  });

  it('a stop ends the wait for a new try, also when the request fails after the stop', async () => {
    const stop = new AbortController();
    const fetchMock = jest.fn(async () => answer(503, {}, { 'Retry-After': '3600' }));
    const client = createMusicBrainz({ contact: undefined, fetch: fetchMock });
    const search = client.searchRecordings('a', 'b', {
      signal: stop.signal,
      onRetry: () => setImmediate(() => stop.abort()),
    });

    await expect(search).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['1', 1_100],
    ['5', 5_000],
    ['3600', 3_600_000],
    ['7200', 3_600_000],
    ['Wed, 21 Oct 2026 07:28:00 GMT', 1_100],
  ])('waits as long as MusicBrainz asks, from 1.1 s to an hour: %s', async (retryAfter, waited) => {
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

  it.each<[string, () => Promise<Response>]>([
    ['a server error (500)', async () => answer(500)],
    ['a refusal of the app (403)', async () => answer(403)],
    ['a 200 answer with an error and no list of recordings', async () => answer(200, { error: 'busy' })],
    ['no network', () => Promise.reject(new TypeError('fetch failed'))],
  ])('asks again after %s', async (_failure, fail) => {
    const { client, fetchMock } = setup([]);
    fetchMock.mockImplementationOnce(fail).mockResolvedValueOnce(answer(200, HIT));

    await expect(client.searchRecordings('a', 'b')).resolves.toHaveLength(2);
  });

  it('finds nothing, without retries, when MusicBrainz refuses the query of one song (400)', async () => {
    const { client, fetchMock } = setup([answer(400)]);
    await expect(client.searchRecordings('a', 'b')).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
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
    await expect(client.searchRecordings('a', 'b', { retry: false })).rejects.toThrow();
  });
});
