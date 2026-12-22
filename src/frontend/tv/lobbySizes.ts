export type LobbyScreen = 'tall' | 'short';

/** Lengths in px. The avatar starts at `top`, below the device chip. */
export type LobbySizes = {
  columns: number;
  avatar: number;
  top: number;
  bottom: number;
  /** Between the avatar and the name. */
  space: number;
  name: number;
  density: 'roomy' | 'dense';
  device: 'chip' | 'icon';
};

type Steps = { upTo: (LobbySizes & { maxPlayers: number })[]; more: LobbySizes };

const roomy = { density: 'roomy', device: 'chip' } as const;
const dense = { density: 'dense', device: 'chip' } as const;
const iconOnly = { density: 'dense', device: 'icon' } as const;

const STEPS: Record<LobbyScreen, Steps> = {
  tall: {
    upTo: [
      { maxPlayers: 3, columns: 4, avatar: 136, top: 44, bottom: 24, space: 14, name: 28, ...roomy },
      { maxPlayers: 7, columns: 4, avatar: 96, top: 42, bottom: 18, space: 12, name: 24, ...roomy },
      { maxPlayers: 9, columns: 5, avatar: 80, top: 42, bottom: 18, space: 10, name: 22, ...roomy },
      { maxPlayers: 14, columns: 5, avatar: 60, top: 37, bottom: 9, space: 5, name: 20, ...dense },
    ],
    more: { columns: 6, avatar: 48, top: 11, bottom: 11, space: 6, name: 18, ...iconOnly },
  },
  short: {
    upTo: [
      { maxPlayers: 3, columns: 4, avatar: 80, top: 38, bottom: 16, space: 10, name: 24, ...roomy },
      { maxPlayers: 7, columns: 4, avatar: 56, top: 33, bottom: 7, space: 4, name: 20, ...dense },
      { maxPlayers: 9, columns: 5, avatar: 52, top: 33, bottom: 7, space: 4, name: 20, ...dense },
      { maxPlayers: 14, columns: 5, avatar: 44, top: 33, bottom: 7, space: 4, name: 18, ...dense },
    ],
    more: { columns: 6, avatar: 40, top: 8, bottom: 8, space: 4, name: 16, ...iconOnly },
  },
};

export const lobbySizes = (players: number, screen: LobbyScreen): LobbySizes => {
  const { upTo, more } = STEPS[screen];

  return upTo.find(({ maxPlayers }) => players <= maxPlayers) ?? more;
};
