import type { MbRecording, MusicBrainzClient } from '../years/musicBrainz';

/** `answers` are keyed `title|artist`, as asked (the CSV text). */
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
