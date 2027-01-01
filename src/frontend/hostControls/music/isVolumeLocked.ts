import type { MusicStatus } from '../../../shared/music';

/** The chosen Speaker has no volume, and no Song file can play that has one. */
export const isVolumeLocked = ({ canPlaySongFiles, devices, speaker }: MusicStatus): boolean =>
  !canPlaySongFiles && devices.some((device) => device.id === speaker?.id && !device.supportsVolume);
