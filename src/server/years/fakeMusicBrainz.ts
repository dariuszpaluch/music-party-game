import type { MbRecording, MusicBrainzClient } from './musicBrainz';

/** Answers from a list, with no network. `answers` are by "title|artist" as asked (the CSV text); `delayMs` lets a test or a screenshot see a running check. */
export const createFakeMusicBrainz = (
  answers: Record<string, MbRecording[]> = {},
  delayMs = 0,
): MusicBrainzClient & { asked: string[] } => {
  const asked: string[] = [];

  return {
    asked,
    searchRecordings: async (title, artist) => {
      const key = `${title}|${artist}`;
      asked.push(key);

      if (delayMs) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }

      return answers[key] ?? [];
    },
  };
};
