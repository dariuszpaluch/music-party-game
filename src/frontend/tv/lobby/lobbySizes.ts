export type LobbyScreen = 'tall' | 'short';

/** Lengths in px. */
export type LobbySizes = {
  columns: number;
  avatarSize: number;
  paddingTop: number;
  paddingBottom: number;
  avatarNameSpace: number;
  nameFontSize: number;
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
      {
        maxPlayers: 3,
        columns: 4,
        avatarSize: 136,
        paddingTop: 44,
        paddingBottom: 24,
        avatarNameSpace: 14,
        nameFontSize: 28,
        ...roomy,
      },
      {
        maxPlayers: 7,
        columns: 4,
        avatarSize: 96,
        paddingTop: 42,
        paddingBottom: 18,
        avatarNameSpace: 12,
        nameFontSize: 24,
        ...roomy,
      },
      {
        maxPlayers: 9,
        columns: 5,
        avatarSize: 80,
        paddingTop: 42,
        paddingBottom: 18,
        avatarNameSpace: 10,
        nameFontSize: 22,
        ...roomy,
      },
      {
        maxPlayers: 14,
        columns: 5,
        avatarSize: 60,
        paddingTop: 37,
        paddingBottom: 9,
        avatarNameSpace: 5,
        nameFontSize: 20,
        ...dense,
      },
    ],
    more: {
      columns: 6,
      avatarSize: 48,
      paddingTop: 11,
      paddingBottom: 11,
      avatarNameSpace: 6,
      nameFontSize: 18,
      ...iconOnly,
    },
  },
  short: {
    upTo: [
      {
        maxPlayers: 3,
        columns: 4,
        avatarSize: 80,
        paddingTop: 38,
        paddingBottom: 16,
        avatarNameSpace: 10,
        nameFontSize: 24,
        ...roomy,
      },
      {
        maxPlayers: 7,
        columns: 4,
        avatarSize: 56,
        paddingTop: 33,
        paddingBottom: 7,
        avatarNameSpace: 4,
        nameFontSize: 20,
        ...dense,
      },
      {
        maxPlayers: 9,
        columns: 5,
        avatarSize: 52,
        paddingTop: 33,
        paddingBottom: 7,
        avatarNameSpace: 4,
        nameFontSize: 20,
        ...dense,
      },
      {
        maxPlayers: 14,
        columns: 5,
        avatarSize: 44,
        paddingTop: 33,
        paddingBottom: 7,
        avatarNameSpace: 4,
        nameFontSize: 18,
        ...dense,
      },
    ],
    more: {
      columns: 6,
      avatarSize: 40,
      paddingTop: 8,
      paddingBottom: 8,
      avatarNameSpace: 4,
      nameFontSize: 16,
      ...iconOnly,
    },
  },
};

export const lobbySizes = (players: number, screen: LobbyScreen): LobbySizes => {
  const { upTo, more } = STEPS[screen];

  return upTo.find(({ maxPlayers }) => players <= maxPlayers) ?? more;
};
