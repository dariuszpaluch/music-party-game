// The 12 avatars a player can pick. The pictures are `src/public/avatars/<id>.svg`.

export const AVATARS = [
  'avatar-1',
  'avatar-2',
  'avatar-3',
  'avatar-4',
  'avatar-5',
  'avatar-6',
  'avatar-7',
  'avatar-8',
  'avatar-9',
  'avatar-10',
  'avatar-11',
  'avatar-12',
] as const;
/** Ids of games saved before the avatars got neutral ids. A saved game is read through this map. */
export const OLD_AVATAR_IDS: Readonly<Record<string, AvatarId>> = Object.freeze({
  kasia: 'avatar-1',
  ola: 'avatar-2',
  tomek: 'avatar-3',
  marta: 'avatar-4',
  piaskowy: 'avatar-5',
  fiolet: 'avatar-6',
  polarny: 'avatar-7',
  grizzly: 'avatar-8',
  panda: 'avatar-9',
  miodowy: 'avatar-10',
  szary: 'avatar-11',
  rudy: 'avatar-12',
});
export type AvatarId = (typeof AVATARS)[number];

export const isAvatarId = (value: unknown): value is AvatarId => AVATARS.some((id) => id === value);

export const freeAvatars = (players: readonly { avatar: AvatarId }[]): AvatarId[] =>
  AVATARS.filter((id) => !players.some((player) => player.avatar === id));

/** A random free avatar other than the current one (the current one when it is the only free one); undefined when none is free. */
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
