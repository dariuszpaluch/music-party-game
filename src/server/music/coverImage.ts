const MAX_COVER_BYTES = 5 * 1024 * 1024;

/** The first bytes of each image type that the app sends. An SVG can hold a script, so it is not here. */
const COVER_TYPES = [
  { type: 'image/jpeg', start: /^\xff\xd8\xff/ },
  { type: 'image/png', start: /^\x89PNG\r\n\x1a\n/ },
  { type: 'image/webp', start: /^RIFF[^]{4}WEBP/ },
] as const;
const START_BYTES = 12;

export type SongFileCover = { bytes: Uint8Array; type: (typeof COVER_TYPES)[number]['type'] };

/** Null when the bytes are too many or not an image that the app sends. The type in the tags can lie, so only the bytes count. */
export const toSongFileCover = (bytes: Uint8Array): SongFileCover | null => {
  const start = Buffer.from(bytes.subarray(0, START_BYTES)).toString('latin1');
  const found = COVER_TYPES.find((known) => known.start.test(start));

  // A copy: the bytes can be a part of a big buffer, which would stay in memory.
  return found && bytes.length <= MAX_COVER_BYTES ? { bytes: Uint8Array.from(bytes), type: found.type } : null;
};
