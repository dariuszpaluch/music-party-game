import type { MusicStatus } from '../../shared/music';

/** The chosen Speaker has no volume, and no Song file can play that has one. */
export const isVolumeLocked = ({ filesCanPlay, devices, speaker }: MusicStatus): boolean =>
  !filesCanPlay && devices.some((device) => device.id === speaker?.id && !device.supportsVolume);
