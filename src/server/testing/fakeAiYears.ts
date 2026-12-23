import type { AiAnswer } from '../../shared/years';
import type { AiYearClient } from '../years/claudeYears';

/** `answers` are keyed `title|artist`, as asked. Any other song is `unknown`. */
export const createFakeAiYears = (answers: Record<string, AiAnswer> = {}): AiYearClient & { asked: string[] } => {
  const asked: string[] = [];

  return {
    asked,
    findYear: async ({ title, artist }) => {
      const key = `${title}|${artist}`;
      asked.push(key);

      return answers[key] ?? 'unknown';
    },
  };
};
