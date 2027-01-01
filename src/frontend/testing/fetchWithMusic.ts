import type { MusicStatus } from '../../shared/music';

export const WORKING_MUSIC: MusicStatus = {
  connected: true,
  canPlaySongFiles: false,
  isSpotifyNeeded: true,
  speaker: { id: 'kitchen', name: 'Kitchen' },
  revealVolume: 50,
  quietVolume: 25,
  devices: [
    { id: 'kitchen', name: 'Kitchen', restricted: false, supportsVolume: true },
    { id: 'salon', name: 'Salon', restricted: false, supportsVolume: true },
  ],
  problem: null,
};

/** A `fetch` that answers each read of the music status by itself. Every other request goes to `others`. */
export const fetchWithMusic =
  (others: typeof fetch, music: () => MusicStatus = () => WORKING_MUSIC): typeof fetch =>
  async (input, init) =>
    String(input).endsWith('/music') ? ({ ok: true, json: async () => music() } as Response) : others(input, init);
