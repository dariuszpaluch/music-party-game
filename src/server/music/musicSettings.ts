import { z } from 'zod';

import { QUIET_VOLUME_DEFAULT, REVEAL_VOLUME_DEFAULT, VOLUME_MAX } from '../../shared/music';
import { KvDocument, type Kv } from '../core';

const settingsSchema = z.object({
  speaker: z.object({ id: z.string(), name: z.string() }).nullable(),
  revealVolume: z.number().int().min(0).max(VOLUME_MAX),
  quietVolume: z.number().int().min(0).max(VOLUME_MAX).default(QUIET_VOLUME_DEFAULT),
});
type MusicSettings = z.infer<typeof settingsSchema>;

/** The speaker and the two volumes that the host chose. */
export const createMusicSettings = (store: Kv) =>
  new KvDocument<MusicSettings>(store, 'music', settingsSchema, () => ({
    speaker: null,
    revealVolume: REVEAL_VOLUME_DEFAULT,
    quietVolume: QUIET_VOLUME_DEFAULT,
  }));

export type MusicSettingsDocument = ReturnType<typeof createMusicSettings>;
