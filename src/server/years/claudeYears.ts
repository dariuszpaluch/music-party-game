import Anthropic from '@anthropic-ai/sdk';
import { constants } from 'http2';

import { MAX_SONG_TEXT } from '../../shared/songs';
import { CONFIRMED_YEAR_MAX, CONFIRMED_YEAR_MIN, type AiAnswer } from '../../shared/years';
import type { Log } from '../game/gameLog';

const MAX_SEARCHES = 2;
const MAX_TOKENS = 8_000;
const MAX_REQUESTS_PER_QUESTION = 4;
const REQUEST_TIMEOUT_MS = 285_000;
const LAST_LINE_YEAR = /^[^\w-]*(\d{4})[^\w-]*$/;
const STOPS_THE_CHECK = new Set([
  constants.HTTP_STATUS_UNAUTHORIZED,
  constants.HTTP_STATUS_FORBIDDEN,
  constants.HTTP_STATUS_REQUEST_TIMEOUT,
  constants.HTTP_STATUS_CONFLICT,
  constants.HTTP_STATUS_TOO_MANY_REQUESTS,
]);
const SEARCH_OUTAGES = new Set<string>(['too_many_requests', 'unavailable']);

type AskedSong = { title: string; artist: string };

/**
 * Asks AI for the Original year of a song. `unknown`: AI gave no year from 1900 to 2100, the API refused the request
 * of this song, or its title or artist is longer than `MAX_SONG_TEXT`: then there is no request. Throws when the API
 * does not answer or refuses every request (a bad key, no credits, a rate limit), and when there is no year because the
 * web search is down.
 */
export type AiYearClient = { findYear: (song: AskedSong) => Promise<AiAnswer> };

type Options = {
  apiKey: string;
  model: string;
  log: Log;
  fetch?: (url: string | URL | Request, init?: RequestInit) => Promise<Response>;
};

const questionOf = ({ title, artist }: AskedSong): string =>
  `In which year was this recording by this artist first released?

Title: ${JSON.stringify(title)}
Artist: ${JSON.stringify(artist)}

Rules:
- Give the year of the earliest official release. When a single came out before the album, give the year of the single.
- Do not take the year of a reissue, a remaster or a compilation. The title can name one, for example "2004 Remaster": then give the year of the original recording.
- When the title names a live version or a remix, give the year of the first release of that version. Else do not take the year of a live version or a remix.
- When the song is a cover, give the year of the version by this artist, not of the original song.
- Search the web, unless you are certain of the year.
- When the sources do not settle the year, the answer is unknown.

Do not explain. End your answer with one line that holds only the year in four digits, or only the word unknown.`;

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

  const isEveryRequestRefused = (): Promise<boolean> =>
    send([{ role: 'user', content: 'Hello' }], 1).then(
      () => false,
      () => true,
    );

  return {
    findYear: async (song) => {
      if (song.title.length > MAX_SONG_TEXT || song.artist.length > MAX_SONG_TEXT) {
        return 'unknown';
      }

      try {
        return await ask(song);
      } catch (error) {
        const isRefusedRequest =
          error instanceof Anthropic.APIError &&
          error.status !== undefined &&
          error.status >= constants.HTTP_STATUS_BAD_REQUEST &&
          error.status < constants.HTTP_STATUS_INTERNAL_SERVER_ERROR &&
          !STOPS_THE_CHECK.has(error.status);

        if (!isRefusedRequest || (await isEveryRequestRefused())) {
          throw error;
        }

        return 'unknown';
      }
    },
  };
};
