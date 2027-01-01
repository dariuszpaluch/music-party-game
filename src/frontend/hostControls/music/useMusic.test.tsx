/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { MusicProblem } from '../../../shared/music';
import { DICTIONARY } from '../../shared/i18n';
import { WORKING_MUSIC } from '../../testing/fetchWithMusic';
import { mount } from '../../testing/mount';
import { HostControlsContext, type HostControls } from '../hostControls';
import { useMusic } from './useMusic';

type Music = ReturnType<typeof useMusic>;

const goodRead = () => ({ ok: true, json: async () => WORKING_MUSIC });
const failedRead = () => ({ ok: false, status: 500, json: async () => ({}) });
const refusedAction = (error: MusicProblem) => ({ ok: false, status: 409, json: async () => ({ error }) });

const TV: HostControls = { t: DICTIONARY.en, game: null, sender: 'tv' };
const PHONE_HOST: HostControls = {
  ...TV,
  sender: 'phoneHost',
  playerKey: 'key-1',
};

const mountMusic = async (
  controls: HostControls = TV,
): Promise<(() => Music) & { showVersion: (version: string) => Promise<void> }> => {
  let music: Music | undefined;

  const Probe = ({ version }: { version: string }) => {
    music = useMusic(version);

    return null;
  };

  const screenWith = (version: string) => (
    <HostControlsContext.Provider value={{ ...controls }}>
      <Probe version={version} />
    </HostControlsContext.Provider>
  );

  const { rerender } = await act(async () => mount(screenWith('v1')));

  return Object.assign(() => music as Music, {
    showVersion: (version: string) => act(async () => rerender(screenWith(version))),
  });
};

const returnToTv = () => act(async () => void window.dispatchEvent(new Event('focus')));

describe('useMusic', () => {
  const realFetch = globalThis.fetch;
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockImplementation(async () => goodRead());
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('shows the problem of a failed read until the next good read', async () => {
    fetchMock.mockImplementationOnce(async () => failedRead());
    const music = await mountMusic();
    expect(music().problem).toBe('failed');

    await returnToTv();

    expect({ status: music().status, problem: music().problem }).toEqual({ status: WORKING_MUSIC, problem: null });
  });

  it('ignores a read that fails after a newer good read', async () => {
    let failOldRead = (): void => undefined;
    fetchMock.mockImplementationOnce(
      () => new Promise((_resolve, reject) => (failOldRead = () => reject(new Error('offline')))),
    );
    const music = await mountMusic();
    await returnToTv();

    await act(async () => failOldRead());

    expect({ status: music().status, problem: music().problem }).toEqual({ status: WORKING_MUSIC, problem: null });
  });

  it('reads the status again when another screen changed it', async () => {
    const music = await mountMusic();
    fetchMock.mockImplementation(async () => ({
      ok: true,
      json: async () => ({ ...WORKING_MUSIC, revealVolume: 80 }),
    }));

    await music.showVersion('v2');

    expect(music().status?.revealVolume).toBe(80);
    await music.showVersion('v2');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/host/music', '/api/host/music']);
  });

  it('reads and changes the music of the Phone host with the Player key', async () => {
    const music = await mountMusic(PHONE_HOST);

    await act(() => music().pickSpeaker('kitchen'));
    await act(() => music().setRevealVolume(60));
    await act(() => music().setQuietVolume(20));

    const read = ['GET', '/api/player/phone-host/music', 'key-1', undefined];
    expect(
      fetchMock.mock.calls.map(([url, { method = 'GET', headers, body }]) => [
        method,
        url,
        headers['X-Player-Key'],
        body && JSON.parse(body),
      ]),
    ).toEqual([
      read,
      ['POST', '/api/player/phone-host/music/speaker', 'key-1', { deviceId: 'kitchen' }],
      read,
      ['POST', '/api/player/phone-host/music/reveal-volume', 'key-1', { percent: 60 }],
      read,
      ['POST', '/api/player/phone-host/music/quiet-volume', 'key-1', { percent: 20 }],
      read,
    ]);
  });

  it('shows no older value of another screen while its own change is on the way', async () => {
    const music = await mountMusic();
    const shown: (number | undefined)[] = [];
    let saved = 30;
    let finishOldRead = (): void => undefined;
    let finishPost = (): void => undefined;
    const read = () => ({
      ok: true,
      json: async () => ({ ...WORKING_MUSIC, revealVolume: saved }),
    });
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finishOldRead = () => resolve(read()))));
    await music.showVersion('v2');
    fetchMock.mockImplementation(async () => read());
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finishPost = () => resolve({ ok: true }))));

    const change = music().setRevealVolume(70);
    await act(async () => finishOldRead());
    shown.push(music().status?.revealVolume);
    await music.showVersion('v3');
    shown.push(music().status?.revealVolume);
    saved = 70;
    await act(async () => {
      finishPost();
      await change;
    });
    shown.push(music().status?.revealVolume);

    expect(shown).toEqual([50, 50, 70]);
  });

  it.each<[string, (music: Music) => Promise<void>, MusicProblem]>([
    ['the choice of the speaker', (music) => music.pickSpeaker('kitchen'), 'speaker-offline'],
    ['a change of the volume', (music) => music.setRevealVolume(60), 'no-volume'],
  ])('keeps the problem of %s after the refresh that follows', async (_action, runAction, problem) => {
    const music = await mountMusic();
    fetchMock.mockClear().mockImplementationOnce(async () => refusedAction(problem));

    await act(() => runAction(music()));

    expect(fetchMock).toHaveBeenLastCalledWith('/api/host/music', {
      headers: {},
    });
    expect(music().problem).toBe(problem);
  });
});
