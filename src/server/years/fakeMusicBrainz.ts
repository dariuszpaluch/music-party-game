import type { MbRecording, MusicBrainzClient } from './musicBrainz';

/**
 * A MusicBrainz that answers from a list, with no network. Without answers it finds nothing.
 * @param answers - Hits by "title|artist" as asked (the CSV text).
 * @param delayMs - Pause before each answer, so a test or a screenshot can see a running check.
 * @returns the client; `asked` lists the searches in order.
 */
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
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      return answers[key] ?? [];
    },
  };
};
