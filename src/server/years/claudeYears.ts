import Anthropic from '@anthropic-ai/sdk';

import { CONFIRMED_YEAR_MAX, CONFIRMED_YEAR_MIN } from '../../shared/years';
import type { AiAnswer } from '../collections/songYear';
import type { Log } from '../game/gameLog';

const MAX_SEARCHES = 2;
const MAX_TOKENS = 8_000;
const MAX_REQUESTS_PER_QUESTION = 4;
const REQUEST_TIMEOUT_MS = 285_000;
const LAST_LINE_YEAR = /^[^\w-]*(\d{4})[^\w-]*$/;
const STOPS_THE_CHECK = new Set([401, 403, 408, 409, 429]);
const SEARCH_OUTAGES = new Set<string>(['too_many_requests', 'unavailable']);

type AskedSong = { title: string; artist: string };

/**
 * Asks AI for the Original year of a song. `unknown`: AI gave no year from 1900 to 2100, or the API refused the request
 * of this song. Throws when the API does not answer or refuses every request (a bad key, no credits, a rate limit), and
 * when there is no year because the web search is down.
 */
export type AiYearClient = { findYear: (song: AskedSong) => Promise<AiAnswer> };

type Options = {
  apiKey: string;
  model: string;
  log: Log;
  fetch?: (url: string | URL | Request, init?: RequestInit) => Promise<Response>;
};

const questionOf = ({ title, artist }: AskedSong): string =>
  `In which year did the first release of this recording by this artist come out?

Title: ${JSON.stringify(title)}
Artist: ${JSON.stringify(artist)}

Take the year of the first release of the recording, as a single or on an album. Do not take the year of a remaster, a compilation or a live version. The title can name a later release, for example "2004 Remaster": give the year of the original recording. Search the web when you are not sure.

End your answer with one line that holds only the year in four digits, or only the word unknown when you cannot find the year.`;

const answerIn = ({ content, stop_reason: stopReason }: Anthropic.Message): AiAnswer => {
  if (stopReason !== 'end_turn') {
    return 'unknown';
  }

  const lines = content
    .map((block) => (block.type === 'text' ? block.text : '\n'))
    .join('')
    .split('\n')
    .filter((line) => line.trim());
  const year = Number(LAST_LINE_YEAR.exec(lines.at(-1) ?? '')?.[1]);

  return year >= CONFIRMED_YEAR_MIN && year <= CONFIRMED_YEAR_MAX ? year : 'unknown';
};

const findSearchOutage = (content: Anthropic.ContentBlock[]): string | undefined =>
  content
    .flatMap((block) =>
      block.type === 'web_search_tool_result' && !Array.isArray(block.content) ? [block.content.error_code] : [],
    )
    .find((errorCode) => SEARCH_OUTAGES.has(errorCode));

const usageLine = ({ title, artist }: AskedSong, { model, message }: { model: string; message: Anthropic.Message }) => {
  const { usage, stop_reason: stopReason } = message;

  return [
    `year-check ai model=${model}`,
    `input=${usage.input_tokens}`,
    `cache-write=${usage.cache_creation_input_tokens ?? 0}`,
    `cache-read=${usage.cache_read_input_tokens ?? 0}`,
    `output=${usage.output_tokens}`,
    `searches=${usage.server_tool_use?.web_search_requests ?? 0}`,
    `song=${JSON.stringify(title)}`,
    `artist=${JSON.stringify(artist)}`,
    `stop=${stopReason}`,
  ].join(' ');
};

/** `AiYearClient` with Claude and its web search. Logs the tokens and the searches of each request. */
export const createClaudeYears = ({ apiKey, model, log, fetch }: Options): AiYearClient => {
  const client = new Anthropic({ apiKey, fetch });

  const send = async (messages: Anthropic.MessageParam[], maxTokens = MAX_TOKENS): Promise<Anthropic.Message> => {
    const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);

    try {
      return await client.messages.create(
        {
          model,
          max_tokens: maxTokens,
          messages,
          tools: [
            {
              type: 'web_search_20260318',
              name: 'web_search',
              max_uses: MAX_SEARCHES,
              allowed_callers: ['direct'],
            },
          ],
        },
        { signal },
      );
    } catch (cause) {
      throw signal.aborted ? new Error(`Claude gave no answer in ${REQUEST_TIMEOUT_MS / 1000} s`, { cause }) : cause;
    }
  };

  const ask = async (song: AskedSong): Promise<AiAnswer> => {
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: questionOf(song) }];
    const content: Anthropic.ContentBlock[] = [];
    let answer: AiAnswer = 'unknown';

    for (let request = 0; request < MAX_REQUESTS_PER_QUESTION; request += 1) {
      const message = await send(messages);
      log(usageLine(song, { model, message }));
      content.push(...message.content);

      if (message.stop_reason !== 'pause_turn') {
        answer = answerIn(message);
        break;
      }

      messages.push({ role: 'assistant', content: message.content });
    }

    const searchOutage = findSearchOutage(content);

    if (answer === 'unknown' && searchOutage) {
      throw new Error(`The web search of Claude failed: ${searchOutage}`);
    }

    return answer;
  };

  /** No credits, a spend limit and web search that is off are also a 400: only a request without the song tells. */
  const refusesEveryRequest = (): Promise<boolean> =>
    send([{ role: 'user', content: 'Hello' }], 1).then(
      () => false,
      () => true,
    );

  return {
    findYear: async (song) => {
      try {
        return await ask(song);
      } catch (error) {
        const isRefusedRequest =
          error instanceof Anthropic.APIError &&
          error.status !== undefined &&
          error.status >= 400 &&
          error.status < 500 &&
          !STOPS_THE_CHECK.has(error.status);

        if (!isRefusedRequest || (await refusesEveryRequest())) {
          throw error;
        }

        return 'unknown';
      }
    },
  };
};
