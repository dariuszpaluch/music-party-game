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

const mountMusic = async (): Promise<() => Music> => {
  let music: Music | undefined;

  const Probe = () => {
    music = useMusic();

    return null;
  };

  await act(async () => void mount(<Probe />));

  return () => music as Music;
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
