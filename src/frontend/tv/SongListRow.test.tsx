/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { SongRow } from '../../shared/songs';
import { SongListRow, type CheckState } from './SongListRow';

const SONG: SongRow = {
  spotifyId: 'T1',
  title: 'Baśka',
  artist: 'Wilki',
  year: 2006,
  source: 'spotify',
  unsure: false,
  collectionYear: 2006,
  conflict: false,
  collections: ['fx-mixed'],
  switchedOn: true,
};

let container: HTMLDivElement;
let root: Root;
const onCheck = jest.fn();
const onEdit = jest.fn();

const render = (song: Partial<SongRow>, check: CheckState = 'idle'): void =>
  act(() =>
    root.render(
      <SongListRow
        song={{ ...SONG, ...song }}
        collectionName="Mixed"
        check={check}
        isSelected={false}
        canPreview
        onSelect={jest.fn()}
        onToggle={jest.fn()}
        onPreview={jest.fn()}
        onCheck={onCheck}
        onEdit={onEdit}
      />,
    ),
  );
const button = (testId: string): HTMLButtonElement =>
  container.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!;
const source = (): string =>
  button('song-source')?.textContent ?? container.querySelector('[data-testid="song-source"]')!.textContent!;

describe('SongListRow', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });
  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    jest.clearAllMocks();
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('offers "Sprawdź" for an unchecked song and queues it on click', () => {
    render({});
    expect(source()).toBe('Spotify · nie sprawdzono');
    expect(button('song-check').textContent).toBe('Sprawdź');
    act(() => button('song-check').click());
    expect(onCheck).toHaveBeenCalledWith(expect.objectContaining({ spotifyId: 'T1' }));
  });

  it('offers "Ponów" for a checked song and for an unsure one', () => {
    render({ source: 'musicbrainz' });
    expect(source()).toBe('MusicBrainz');
    expect(button('song-check').textContent).toBe('Ponów');
    render({ unsure: true });
    expect(source()).toBe('niepewny');
    expect(button('song-check').textContent).toBe('Ponów');
  });

  it('disables the button while the song is checked or waits, and says so', () => {
    render({}, 'checking');
    expect(source()).toBe('Sprawdzam…');
    expect(button('song-check').disabled).toBe(true);
    render({}, 'queued');
    expect(source()).toBe('W kolejce');
    expect(button('song-check').textContent).toBe('W kolejce');
    expect(button('song-check').disabled).toBe(true);
  });

  it('names the year source once, in "Skąd rok", and has no check button for a printed or hand-fixed year', () => {
    for (const [source, name] of [
      ['printed', 'z karty'],
      ['fixed', 'ustawiony ręcznie'],
    ] as const) {
      render({ source });
      expect(container.querySelector('[data-testid="song-check"]')).toBeNull();
      expect(container.querySelector('[data-testid="song-source"]')?.textContent).toBe(name);
      expect(container.textContent?.split(name)).toHaveLength(2);
    }
  });

  it('shows the year inside its pill, over the year colour', () => {
    render({});
    const year = container.querySelector('[data-testid="song-year"]');
    expect(year?.textContent).toBe('2006');
    expect(year?.firstElementChild?.className).toContain('yearFill');
  });

  it('opens the editor from the pencil and from the "niepewny" chip', () => {
    render({ unsure: true });
    act(() => button('song-source').click());
    act(() => button('song-edit').click());
    expect(onEdit).toHaveBeenCalledTimes(2);
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ spotifyId: 'T1' }));
  });
});
