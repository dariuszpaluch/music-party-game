import { createClaudeYears } from './claudeYears';

const SONG = { title: 'Bad Bad Leroy Brown - 2004 Remaster', artist: 'Jim Croce' };
const KEY = 'sk-ant-test-key';
const SENDS_WITH_RETRIES = 3;
const USAGE = {
  input_tokens: 1200,
  output_tokens: 80,
  cache_creation_input_tokens: 30,
  cache_read_input_tokens: 40,
  server_tool_use: { web_search_requests: 2 },
};

const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'retry-after-ms': '1' },
  });
const text = (value: string) => ({ type: 'text', text: value });
const search = (content: unknown = []) => ({ type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content });
const failedSearch = (errorCode: string) => search({ type: 'web_search_tool_result_error', error_code: errorCode });
const message = (content: unknown[], stopReason = 'end_turn'): Response =>
  answer(200, { id: 'msg_1', type: 'message', role: 'assistant', content, stop_reason: stopReason, usage: USAGE });
const refused = (status: number, type = 'invalid_request_error'): Response =>
  answer(status, { type: 'error', error: { type, message: 'refused' } });

const setup = (answers: Response[]) => {
  const bodies: Record<string, unknown>[] = [];
  const log = jest.fn<void, [string]>();
  const client = createClaudeYears({
    apiKey: KEY,
    model: 'claude-opus-5-5',
    log,
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      const next = answers.shift();

      if (!next) {
        throw new TypeError('network down');
      }

      return next;
    },
  });

  return { client, bodies, log };
};

describe('createClaudeYears', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('asks the model for the first release of the recording, with at most 2 web searches', async () => {
    const { client, bodies } = setup([message([text('1973')])]);
    await expect(client.findYear(SONG)).resolves.toBe(1973);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({
      model: 'claude-opus-5-5',
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 2, allowed_callers: ['direct'] }],
    });
    const question = JSON.stringify(bodies[0].messages);
    [SONG.title, SONG.artist, 'first released', 'remaster', 'compilation', 'live version', 'cover', 'unknown'].forEach(
      (part) => expect(question).toContain(part),
    );
  });

  it.each([
    ['the last line, after other text', [text('It came out as a single.\n\n1973')], 1973],
    ['a last line in its own block, after a search', [text('I will search.'), search(), text('1973')], 1973],
    ['a year in a citation block of its own', [text('**'), text('1973'), text('**')], 1973],
    ['a sentence that citations split into blocks', [text('The 2004 Remaster came out in '), text('2004')], 'unknown'],
    ['a year in bold with a full stop', [text('**1973**.')], 1973],
    ['the first year that counts', [text('1900')], 1900],
    ['the last year that counts', [text('2100')], 2100],
    ['the word unknown', [text('No source agrees.\nunknown')], 'unknown'],
    ['a year before 1900', [text('1899')], 'unknown'],
    ['a year after 2100', [text('2101')], 'unknown'],
    ['a number that is not a year', [text('19735')], 'unknown'],
    ['two years', [text('1973 or 1974')], 'unknown'],
    ['a year only in the middle of the text', [text('1973\nI am not sure.')], 'unknown'],
    ['no text', [], 'unknown'],
  ])('reads the answer: %s', async (_, content, expected) => {
    const { client } = setup([message(content)]);
    await expect(client.findYear(SONG)).resolves.toBe(expected);
  });

  it.each([['refusal'], ['max_tokens'], ['model_context_window_exceeded']])(
    'takes no year from an answer that stopped with %s',
    async (stopReason) => {
      const { client } = setup([message([text('1973')], stopReason)]);
      await expect(client.findYear(SONG)).resolves.toBe('unknown');
    },
  );

  it.each([['too_many_requests'], ['unavailable']])(
    'fails when a web search ended with %s and the answer has no year',
    async (errorCode) => {
      const { client } = setup([message([failedSearch(errorCode), text('unknown')])]);
      await expect(client.findYear(SONG)).rejects.toThrow(errorCode);
    },
  );

  it('fails when the web search failed in a paused part of the answer', async () => {
    const { client } = setup([message([failedSearch('unavailable')], 'pause_turn'), message([text('unknown')])]);
    await expect(client.findYear(SONG)).rejects.toThrow('unavailable');
  });

  it.each([
    ['a year in spite of a failed search', 'unavailable', '1973', 1973],
    ['`unknown` after too many searches', 'max_uses_exceeded', 'unknown', 'unknown'],
  ])('takes %s', async (_, errorCode, lastLine, expected) => {
    const { client } = setup([message([failedSearch(errorCode), text(lastLine)])]);
    await expect(client.findYear(SONG)).resolves.toBe(expected);
  });

  it.each([
    ['title', { ...SONG, title: 'x'.repeat(201) }],
    ['artist', { ...SONG, artist: 'x'.repeat(201) }],
  ])('sends no question about a song with a %s of more than 200 characters', async (_, song) => {
    const { client, bodies } = setup([message([text('1973')])]);
    await expect(client.findYear(song)).resolves.toBe('unknown');
    expect(bodies).toEqual([]);
  });

  it('sends a paused answer back unchanged and reads the rest', async () => {
    const paused = [{ type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'croce' } }];
    const { client, bodies } = setup([message(paused, 'pause_turn'), message([text('1973')])]);
    await expect(client.findYear(SONG)).resolves.toBe(1973);
    expect(bodies[1]).toEqual({
      ...bodies[0],
      messages: [...(bodies[0].messages as unknown[]), { role: 'assistant', content: paused }],
    });
  });

  it('gives up on an answer that pauses again and again', async () => {
    const { client, bodies } = setup(Array.from({ length: 10 }, () => message([text('1973')], 'pause_turn')));
    await expect(client.findYear(SONG)).resolves.toBe('unknown');
    expect(bodies.length).toBeLessThan(10);
  });

  it('gives `unknown` when the API refuses the request of this song only', async () => {
    const { client, bodies } = setup([refused(400), message([], 'max_tokens')]);
    await expect(client.findYear(SONG)).resolves.toBe('unknown');
    expect(JSON.stringify(bodies[1])).not.toContain(SONG.artist);
    expect(bodies[1]).toMatchObject({ model: 'claude-opus-5-5', tools: bodies[0].tools, max_tokens: 1 });
  });

  it.each([
    ['no credits or a spend limit (400)', 400, 'invalid_request_error'],
    ['a billing problem (402)', 402, 'billing_error'],
    ['a model that does not exist (404)', 404, 'not_found_error'],
  ])('fails when the API refuses every request: %s', async (_, status, type) => {
    const { client } = setup([refused(status, type), refused(status, type)]);
    await expect(client.findYear(SONG)).rejects.toMatchObject({ status });
  });

  it.each([[401], [403]])('fails at once on %i', async (status) => {
    const { client, bodies } = setup([refused(status)]);
    await expect(client.findYear(SONG)).rejects.toMatchObject({ status });
    expect(bodies).toHaveLength(1);
  });

  it.each([[408], [409], [429], [500], [529]])(
    'fails on %i after the retries, also when the API works again',
    async (status) => {
      const { client, bodies } = setup([
        ...Array.from({ length: SENDS_WITH_RETRIES }, () => refused(status, 'api_error')),
        message([], 'max_tokens'),
      ]);
      await expect(client.findYear(SONG)).rejects.toMatchObject({ status });
      expect(bodies).toEqual(Array.from({ length: SENDS_WITH_RETRIES }, () => bodies[0]));
    },
  );

  it('sends a question that gets no answer in time only once', async () => {
    const timeLimit = AbortSignal.timeout(20);
    jest.spyOn(AbortSignal, 'timeout').mockReturnValue(timeLimit);
    let sent = 0;
    const client = createClaudeYears({
      apiKey: KEY,
      model: 'claude-opus-5-5',
      log: jest.fn(),
      fetch: (_url, init) => {
        sent += 1;

        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        });
      },
    });
    await expect(client.findYear(SONG)).rejects.toThrow('no answer');
    expect(sent).toBe(1);
  });

  it('fails on a network error, and the error does not hold the key', async () => {
    const { client } = setup([]);
    const error: unknown = await client.findYear(SONG).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).not.toContain(KEY);
  });

  it('logs the tokens and the searches of each call, without the key', async () => {
    const { client, log } = setup([message([], 'pause_turn'), message([text('1973')])]);
    await client.findYear(SONG);
    const line =
      'year-check ai model=claude-opus-5-5 input=1200 cache-write=30 cache-read=40 output=80 searches=2 song="Bad Bad Leroy Brown - 2004 Remaster" artist="Jim Croce"';
    expect(log.mock.calls).toEqual([[`${line} stop=pause_turn`], [`${line} stop=end_turn`]]);
  });
});
