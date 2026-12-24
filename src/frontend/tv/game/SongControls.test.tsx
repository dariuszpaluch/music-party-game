/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { mount, type Mounted } from '../../testing/mount';
import { SongControls } from './SongControls';

type Props = Parameters<typeof SongControls>[0];

const base: Props = {
  status: undefined,
  quietVolumePlays: true,
  setRevealVolume: async () => undefined,
  setQuietVolume: async () => undefined,
  paused: false,
  hasProblem: false,
  songId: 'song-1',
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

  it('starts the time again when a Music problem goes away, but not when a Pause clears it', () => {
    jest.useFakeTimers();
    const { byTestId, rerender } = render({ startMs: 30_000, hasProblem: true });
    const status = (): string | undefined => byTestId('song-status')?.textContent ?? undefined;
    const show = (props: Partial<Props>): void => rerender(<SongControls {...base} startMs={30_000} {...props} />);
    act(() => jest.advanceTimersByTime(5_000));
    expect(status()).toBe('0:35');

    show({});
    expect(status()).toBe('0:30');

    act(() => jest.advanceTimersByTime(5_000));
    show({ hasProblem: true });
    show({ hasProblem: true, paused: true });
    show({ paused: true });
    expect(status()).toBe('0:35');
    jest.useRealTimers();
  });

  it('calls the actions of the buttons', async () => {
    const [onTogglePause, onSeek, onOmitSong] = [jest.fn(), jest.fn().mockResolvedValue('accepted'), jest.fn()];
    const { byTestId } = render({ onTogglePause, onSeek, onOmitSong });
    act(() => byTestId('pause-toggle')?.click());
    await act(async () => byTestId('seek-forward')?.click());
    act(() => byTestId('omit-song')?.click());
    expect([onTogglePause, onSeek, onOmitSong].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('has the Omit song button with a sub-line, and Repeat turn, only in the placing step', () => {
    expect(render({}).byTestId('omit-song')?.textContent).toBe('Wyłącz piosenkęna stałe');

    const { byTestId } = render({ isPlacing: false });
    expect(byTestId('omit-song')).toBeNull();
    expect(byTestId('repeat-turn')).toBeNull();
  });
});
