/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { MusicProblem, MusicStatus } from '../../shared/music';
import { mount } from '../testing/mount';
import { useMusic } from './useMusic';

type Music = ReturnType<typeof useMusic>;

const WORKING_MUSIC: MusicStatus = {
  connected: true,
  speaker: { id: 'kitchen', name: 'Kitchen' },
  revealVolume: 50,
  quietVolume: 25,
  canPlaySongFiles: false,
  devices: [],
  problem: null,
};

const goodRead = () => ({ ok: true, json: async () => WORKING_MUSIC });
const failedRead = () => ({ ok: false, status: 500, json: async () => ({}) });
const refusedAction = (error: MusicProblem) => ({ ok: false, status: 409, json: async () => ({ error }) });

const mountMusic = async (): Promise<(() => Music) & { showVersion: (version: string) => Promise<void> }> => {
  let music: Music | undefined;

  const Probe = ({ version }: { version: string }) => {
    music = useMusic(version);

    return null;
  };

  const { rerender } = await act(async () => mount(<Probe version="v1" />));

  return Object.assign(() => music as Music, {
    showVersion: (version: string) => act(async () => rerender(<Probe version={version} />)),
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
    expect(fetchMock.mock.calls).toEqual([['/api/host/music'], ['/api/host/music']]);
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

    expect(fetchMock).toHaveBeenLastCalledWith('/api/host/music');
    expect(music().problem).toBe(problem);
  });
});
