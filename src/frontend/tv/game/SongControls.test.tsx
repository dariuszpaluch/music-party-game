/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { ActionResult } from '../../shared/useAction';
import { mount, type Mounted } from '../../testing/mount';
import { SongControls } from './SongControls';

type Props = Parameters<typeof SongControls>[0];

const base: Props = {
  status: undefined,
  quietVolumePlays: true,
  setRevealVolume: async () => undefined,
  setQuietVolume: async () => undefined,
  paused: false,
  songId: 'song-1',
  songPlayId: 'play-1',
  startMs: 0,
  durationMs: null,
  revealed: false,
  isPlacing: true,
  canSeek: true,
  canRepeat: true,
  canOmitSong: true,
  disabled: false,
  onTogglePause: () => undefined,
  onSeek: async () => 'accepted',
  onRepeat: () => undefined,
  onOmitSong: () => undefined,
};

const render = (props: Partial<Props>): Mounted => mount(<SongControls {...base} {...props} />);

describe('SongControls', () => {
  it('shows "Gra teraz", the status and a spinning record while the music plays', () => {
    const { container, byTestId } = render({});
    expect(container.textContent).toContain('Gra teraz');
    expect(byTestId('song-status')?.textContent).toBe('0:00');
    expect(byTestId('pause-toggle')?.textContent).toBe('Pauza');
    expect(container.querySelector('.spin')).not.toBeNull();
  });

  it('shows "Pauza" and "Wznów" and stops the record on pause', () => {
    const { container, byTestId } = render({ paused: true });
    expect(container.textContent).toContain('Pauza');
    expect(byTestId('pause-toggle')?.textContent).toBe('Wznów');
    expect(container.querySelector('.spin')).toBeNull();
  });

  it('says "odsłona" at the reveal', () => {
    expect(render({ revealed: true }).byTestId('song-status')?.textContent).toBe('odsłona · 0:00');
  });

  it('starts the time at the song start of the settings', () => {
    expect(render({ startMs: 30_000, durationMs: 225_000 }).byTestId('song-status')?.textContent).toBe('0:30 / 3:45');
  });

  it('shows the length of the song when the speaker reports it', () => {
    expect(render({ durationMs: 225_000 }).byTestId('song-status')?.textContent).toBe('0:00 / 3:45');
    expect(render({ durationMs: 225_000, revealed: true }).byTestId('song-status')?.textContent).toBe(
      'odsłona · 0:00 / 3:45',
    );
  });

  it('counts the song time, stops it on pause and moves it with "+15 s"', async () => {
    jest.useFakeTimers();
    const { byTestId } = render({});
    const status = (): string | undefined => byTestId('song-status')?.textContent ?? undefined;
    act(() => jest.advanceTimersByTime(3_000));
    expect(status()).toBe('0:03');
    await act(async () => {
      byTestId('seek-forward')?.click();
      await Promise.resolve();
    });
    expect(status()).toBe('0:18');
    jest.useRealTimers();
  });

  it.each<[string, Partial<Props>, string]>([
    ['starts again when the same song plays from its start', { songPlayId: 'play-2' }, '0:30'],
    ['starts again with a new song', { songId: 'song-2' }, '0:30'],
    ['goes on when nothing new plays', {}, '1:20'],
    ['goes on when the server started again and does not know the play', { songPlayId: null }, '1:20'],
  ])('the song time %s', (_case, change, shown) => {
    jest.useFakeTimers();
    const props = { ...base, startMs: 30_000 };
    const { byTestId, rerender } = mount(<SongControls {...props} />);
    act(() => jest.advanceTimersByTime(50_000));

    rerender(<SongControls {...props} {...change} />);

    expect(byTestId('song-status')?.textContent).toBe(shown);
    jest.useRealTimers();
  });

  it('starts the time of a new song again when its play comes after the song', () => {
    jest.useFakeTimers();
    const { byTestId, rerender } = mount(<SongControls {...base} />);
    rerender(<SongControls {...base} songId="song-2" />);
    act(() => jest.advanceTimersByTime(5_000));
    expect(byTestId('song-status')?.textContent).toBe('0:05');

    rerender(<SongControls {...base} songId="song-2" songPlayId="play-2" />);
    act(() => jest.advanceTimersByTime(2_000));

    expect(byTestId('song-status')?.textContent).toBe('0:02');
    jest.useRealTimers();
  });

  it('adds "+15 s" to the new play when the seek waited for it', async () => {
    let answerSeek = (): void => undefined;
    const onSeek = () => new Promise<ActionResult>((resolve) => (answerSeek = () => resolve('accepted')));
    const { byTestId, rerender } = mount(<SongControls {...base} onSeek={onSeek} />);
    act(() => byTestId('seek-forward')?.click());
    rerender(<SongControls {...base} onSeek={onSeek} songPlayId="play-2" />);

    await act(async () => answerSeek());

    expect(byTestId('song-status')?.textContent).toBe('0:15');
  });

  it('calls the actions of the buttons', async () => {
    const [onTogglePause, onSeek, onOmitSong] = [jest.fn(), jest.fn().mockResolvedValue('accepted'), jest.fn()];
    const { byTestId } = render({ onTogglePause, onSeek, onOmitSong });
    act(() => byTestId('pause-toggle')?.click());
    await act(async () => byTestId('seek-forward')?.click());
    act(() => byTestId('omit-song')?.click());
    expect([onTogglePause, onSeek, onOmitSong].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 1]);
  });

  const SPEAKER = { id: 'tv-1', name: 'TV' };
  const NO_VOLUME = [{ ...SPEAKER, restricted: false, supportsVolume: false }];
  const status = {
    connected: true,
    canPlaySongFiles: false,
    speaker: null,
    revealVolume: 50,
    quietVolume: 25,
    devices: [],
    problem: null,
  };

  it.each<[string, Partial<NonNullable<Props['status']>>, boolean]>([
    ['locked with no Speaker', {}, true],
    ['locked with a Speaker without a volume', { speaker: SPEAKER, devices: NO_VOLUME }, true],
    ['open with no Speaker when Song files can play', { canPlaySongFiles: true }, false],
    [
      'open with a Speaker without a volume when Song files can play',
      { canPlaySongFiles: true, speaker: SPEAKER, devices: NO_VOLUME },
      false,
    ],
  ])('the volume buttons are %s', (_case, change, locked) => {
    const { byTestId } = render({ status: { ...status, ...change } });

    expect(['volume-down', 'volume-up'].map((id) => byTestId<HTMLButtonElement>(id)?.disabled)).toEqual([
      locked,
      locked,
    ]);
  });

  it('has the Omit song button with a sub-line, and Repeat turn, only in the placing step', () => {
    expect(render({}).byTestId('omit-song')?.textContent).toBe('Wyłącz piosenkęna stałe');

    const { byTestId } = render({ isPlacing: false });
    expect(byTestId('omit-song')).toBeNull();
    expect(byTestId('repeat-turn')).toBeNull();
  });
});
