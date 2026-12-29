/** The address of a cover from a Song file starts with it, and a random id follows. Any other cover is from Spotify. */
export const FILE_COVER_PATH = '/api/covers/';

export const isFileCover = (cover: string): boolean => cover.startsWith(FILE_COVER_PATH);
