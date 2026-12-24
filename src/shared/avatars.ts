/** The pictures are `src/public/avatars/<id>.svg`. A missing number is a removed avatar: do not use it again. A saved game with a removed avatar does not fit and starts as an empty lobby. */
export const AVATARS = [
  'avatar-1',
  'avatar-2',
  'avatar-3',
  'avatar-4',
  'avatar-5',
  'avatar-8',
  'avatar-9',
  'avatar-11',
  'avatar-12',
  'avatar-13',
  'avatar-15',
  'avatar-17',
  'avatar-18',
  'avatar-20',
  'avatar-21',
  'avatar-22',
  'avatar-23',
  'avatar-24',
  'avatar-25',
  'avatar-26',
  'avatar-27',
  'avatar-28',
  'avatar-30',
  'avatar-31',
] as const;

export type AvatarId = (typeof AVATARS)[number];

export const isAvatarId = (value: unknown): value is AvatarId => AVATARS.some((id) => id === value);

export const freeAvatars = (players: readonly { avatar: AvatarId }[]): AvatarId[] =>
  AVATARS.filter((id) => !players.some((player) => player.avatar === id));

/** Gives the current avatar only when it is the only free one; undefined when none is free. */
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
