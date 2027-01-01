import { cpSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import type { HostDataName, TvView } from '../../shared/game';
import { createFakeMusic } from '../music/fakeMusic';
import { startTestParty, type TestParty } from '../testing/testParty';

const FIXTURES = path.join(__dirname, '../collections/fixtures');
const SONG_ID = 'AAAAAAAAAAAAAAAAAAAAA1';
const NAMES: HostDataName[] = ['collections', 'music'];

/** The TV page that hears about a change which another page sent. */
const openOtherTv = async (party: TestParty) => {
  const abort = new AbortController();
  const reader = (await fetch(`${party.url}/api/host/events`, { signal: abort.signal })).body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const nextView = async (): Promise<TvView> => {
    for (;;) {
      const match = /event: view\ndata: (.*)\n\n/.exec(buffer);

      if (match) {
        buffer = buffer.slice(match.index + match[0].length);

        return JSON.parse(match[1]) as TvView;
      }

      const { value, done } = await reader.read();

      if (done) {
        throw new Error('the stream of the TV ended');
      }

      buffer += decoder.decode(value, { stream: true });
    }
  };

  let latest = await nextView();

  /** The join marks the end of the views of `change`. */
  const changedBy = async (change: () => Promise<unknown>): Promise<HostDataName[]> => {
    const before = latest;
    await change();
    await party.join('Marker');

    while (latest.players.length === before.players.length) {
      latest = await nextView();
    }

    return NAMES.filter((name) => latest.hostDataVersions[name] !== before.hostDataVersions[name]);
  };

  return { changedBy, close: () => abort.abort() };
};

describe('the host data that another TV reads again', () => {
  let collectionsDir: string;
  let party: TestParty;
  let tv: Awaited<ReturnType<typeof openOtherTv>>;

  beforeEach(async () => {
    collectionsDir = mkdtempSync(path.join(tmpdir(), 'collections-'));
    cpSync(FIXTURES, collectionsDir, { recursive: true });
    party = await startTestParty({ collectionsDir, music: createFakeMusic() });
    tv = await openOtherTv(party);
  });

  afterEach(async () => {
    tv.close();
    await party.stop();
    rmSync(collectionsDir, { recursive: true });
  });

  const accepted = async (request: Promise<Response>): Promise<void> => expect((await request).ok).toBe(true);

  it.each<[string, HostDataName[], () => Promise<void>]>([
    ['a login to Spotify', ['music'], () => party.loginToSpotify()],
    ['the Quiet volume', ['music'], () => accepted(party.send('/api/host/music/quiet-volume', { percent: 10 }))],
    ['the Reveal volume', ['music'], () => accepted(party.send('/api/host/music/reveal-volume', { percent: 70 }))],
    [
      'the picked Collections, which also say if the music needs a Speaker',
      ['collections', 'music'],
      () => accepted(party.send('/api/host/collections', { code: 'fx-mixed', isChosen: true })),
    ],
    [
      'a Switched-off song, which changes the counts',
      ['collections', 'music'],
      () =>
        accepted(
          party.send('/api/host/songs/switch', {
            songIds: [SONG_ID],
            switchedOn: false,
          }),
        ),
    ],
    [
      'a Confirmed year, which can put a check on a Collection',
      ['collections', 'music'],
      () => accepted(party.put(`/api/host/songs/${SONG_ID}/year`, { year: 1973 })),
    ],
  ])('is new after %s', async (_change, expected, change) => {
    expect(await tv.changedBy(change)).toEqual(expected);
  });

  it('is new after the choice of the Speaker', async () => {
    await party.loginToSpotify();
    tv.close();
    tv = await openOtherTv(party);

    const choose = () => accepted(party.send('/api/host/music/speaker', { deviceId: 'sonos-salon' }));

    expect(await tv.changedBy(choose)).toEqual(['music']);
  });

  it('is new after a volume that the Speaker refuses, because the app saves it', async () => {
    await party.loginToSpotify();
    await party.send('/api/host/music/speaker', { deviceId: 'echo-taras' });
    tv.close();
    tv = await openOtherTv(party);

    const change = async () =>
      expect((await party.send('/api/host/music/quiet-volume', { percent: 10 })).status).toBe(409);

    expect(await tv.changedBy(change)).toEqual(['music']);
  });

  it('is new after the choice of a Speaker that does not answer, because the app saves it', async () => {
    await party.startGame({ players: ['Kasia'] });
    tv.close();
    tv = await openOtherTv(party);

    const choose = async () =>
      expect((await party.send('/api/host/music/speaker', { deviceId: 'sonos-lazienka' })).status).toBe(409);

    expect(await tv.changedBy(choose)).toEqual(['music']);
  });

  it('stays the same after a refused choice and a change of the game', async () => {
    const change = async () => {
      expect((await party.send('/api/host/collections', { code: 'missing', isChosen: true })).status).toBe(400);
      await accepted(party.send('/api/host/game/target', { target: 7 }));
    };

    expect(await tv.changedBy(change)).toEqual([]);
  });
});
