// The 12 avatars a player can pick. The pictures are `src/public/avatars/<id>.svg`.

export const AVATARS = [
  'kasia',
  'ola',
  'tomek',
  'marta',
  'piaskowy',
  'fiolet',
  'polarny',
  'grizzly',
  'panda',
  'miodowy',
  'szary',
  'rudy',
] as const;
export type AvatarId = (typeof AVATARS)[number];

/**
 * Type guard for an avatar id that came from outside (a request body).
 * @param value - Anything.
 */
export const isAvatarId = (value: unknown): value is AvatarId => AVATARS.some((id) => id === value);

/**
 * The avatars nobody holds, in the fixed order of `AVATARS`.
 * @param players - Players of the game.
 * @returns the free avatars.
 */
export const freeAvatars = (players: readonly { avatar: AvatarId }[]): AvatarId[] =>
  AVATARS.filter((id) => !players.some((player) => player.avatar === id));

/**
 * A random free avatar other than the current one ("Wylosuj"); the current one when it is the only free one.
 * @param taken - Avatars of the other players.
 * @param current - The avatar now picked, if any.
 * @param random - Random number in [0, 1); injected for tests.
 * @returns the avatar, or undefined when nothing is free.
 */
export const rollAvatar = (
  taken: readonly AvatarId[],
  current: AvatarId | undefined,
  random: () => number = Math.random,
): AvatarId | undefined => {
  const free = AVATARS.filter((id) => !taken.includes(id));
  const others = free.filter((id) => id !== current);
  const pool = others.length ? others : free;
  return pool[Math.floor(random() * pool.length)];
};
