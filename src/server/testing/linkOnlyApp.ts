import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { startTestParty, type TestParty, type TestPartyOptions } from './testParty';

export const LINK_ONLY_IDS = ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08'];
export const LINK_ONLY_GUESTS = { players: ['Kasia', 'Ola'], collections: ['links'] };

/** A test party with no Steal window. Its only collection file, `links.csv` in `dir`, holds Spotify links. */
export const startLinkOnlyApp = async (options: TestPartyOptions = {}): Promise<TestParty & { dir: string }> => {
  const dir = mkdtempSync(path.join(tmpdir(), 'link-only-'));
  writeFileSync(
    path.join(dir, 'links.csv'),
    `spotify\n${LINK_ONLY_IDS.map((id) => `https://open.spotify.com/track/${id}`).join('\n')}\n`,
  );
  const party = await startTestParty({ collectionsDir: dir, stealMs: 0, ...options });

  return {
    ...party,
    dir,
    stop: async () => {
      await party.stop();
      rmSync(dir, { recursive: true });
    },
  };
};
