/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { SongControls } from './SongControls';

type Props = Parameters<typeof SongControls>[0];

const base: Props = {
  status: undefined,
  quietVolumePlays: true,
  setRevealVolume: async () => undefined,
  setQuietVolume: async () => undefined,
  paused: false,
  songId: 'song-1',
  startMs: 0,
  durationMs: null,
  revealed: false,
  canSeek: true,
  canRepeat: true,
  canSkip: true,
  disabled: false,
  onTogglePause: () => undefined,
  onSeek: async () => undefined,
  onRepeat: () => undefined,
  onSkip: () => undefined,
};

const render = (props: Partial<Props>): HTMLDivElement => {
  const container = document.createElement('div');
  document.body.append(container);
  act(() => createRoot(container).render(<SongControls {...base} {...props} />));

  return container;
};

const byId = (container: HTMLElement, id: string): HTMLButtonElement | null =>
  container.querySelector(`[data-testid="${id}"]`);

describe('SongControls', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it('shows "Gra teraz", the status and a spinning record while the music plays', () => {
    const container = render({});
    expect(container.textContent).toContain('Gra teraz');
    expect(byId(container, 'song-status')?.textContent).toBe('0:00');
    expect(byId(container, 'pause-toggle')?.textContent).toBe('Pauza');
    expect(container.querySelector('.spin')).not.toBeNull();
  });

  it('shows "Pauza" and "Wznów" and stops the record on pause', () => {
    const container = render({ paused: true });
    expect(container.textContent).toContain('Pauza');
    expect(byId(container, 'pause-toggle')?.textContent).toBe('Wznów');
    expect(container.querySelector('.spin')).toBeNull();
  });

  it('says "odsłona" at the reveal', () => {
    expect(byId(render({ revealed: true }), 'song-status')?.textContent).toBe('odsłona · 0:00');
  });

  it('starts the time at the song start of the settings', () => {
    expect(byId(render({ startMs: 30_000, durationMs: 225_000 }), 'song-status')?.textContent).toBe('0:30 / 3:45');
  });

  it('shows the length of the song when the speaker reports it', () => {
    expect(byId(render({ durationMs: 225_000 }), 'song-status')?.textContent).toBe('0:00 / 3:45');
    expect(byId(render({ durationMs: 225_000, revealed: true }), 'song-status')?.textContent).toBe(
      'odsłona · 0:00 / 3:45',
    );
  });

  it('counts the song time, stops it on pause and moves it with "+15 s"', async () => {
    jest.useFakeTimers();
    const container = render({});
    const status = (): string | undefined => byId(container, 'song-status')?.textContent ?? undefined;
    act(() => jest.advanceTimersByTime(3_000));
    expect(status()).toBe('0:03');
    await act(async () => {
      byId(container, 'seek-forward')?.click();
      await Promise.resolve();
    });
    expect(status()).toBe('0:18');
    jest.useRealTimers();
  });

  it('calls the actions of the buttons', async () => {
    const [onTogglePause, onSeek, onSkip] = [jest.fn(), jest.fn().mockResolvedValue(undefined), jest.fn()];
    const container = render({ onTogglePause, onSeek, onSkip });
    act(() => byId(container, 'pause-toggle')?.click());
    await act(async () => byId(container, 'seek-forward')?.click());
    act(() => byId(container, 'disable-song')?.click());
    expect([onTogglePause, onSeek, onSkip].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('skips with a sub-line, and only when the song can be skipped', () => {
    expect(byId(render({}), 'disable-song')?.textContent).toBe('Pomiń piosenkęwyłączy ją na stałe');
    expect(byId(render({ canSkip: false }), 'disable-song')).toBeNull();
  });

  it('hides "+15 s" and "Powtórz turę" when the game does not allow them', () => {
    const container = render({ canSeek: false, canRepeat: false });
    expect(byId(container, 'seek-forward')).toBeNull();
    expect(byId(container, 'repeat-turn')).toBeNull();
  });
});
