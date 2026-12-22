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
  source: 'csv',
  unsure: false,
  isChecked: false,
  collections: ['fx-mixed'],
  switchedOn: true,
};

let container: HTMLDivElement;
let root: Root;
const onCheck = jest.fn();
const onEdit = jest.fn();
const onConfirmYear = jest.fn();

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
        onConfirmYear={onConfirmYear}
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
    expect(source()).toBe('z CSV');
    expect(button('song-check').textContent).toBe('Sprawdź');
    act(() => button('song-check').click());
    expect(onCheck).toHaveBeenCalledWith(expect.objectContaining({ spotifyId: 'T1' }));
  });

  it('offers "Ponów" for a checked song and for an unsure one', () => {
    render({ isChecked: true });
    expect(source()).toBe('z CSV');
    expect(button('song-check').textContent).toBe('Ponów');
    render({ isChecked: true, unsure: true, proposedMusicBrainz: 2004 });
    expect(source()).toBe('MusicBrainz: 2004');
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

  it('shows an auto-confirmed song as checked, with no warning, and offers "Ponów"', () => {
    render({ source: 'auto-confirmed', isChecked: true });
    expect(source()).toBe('z CSV · sprawdzony');
    expect(button('song-check').textContent).toBe('Ponów');
  });

  it('names the year source once, in "Skąd rok", and has no check button for a Confirmed year', () => {
    const name = 'z CSV · potwierdzony';
    render({ source: 'confirmed' });
    expect(container.querySelector('[data-testid="song-check"]')).toBeNull();
    expect(container.querySelector('[data-testid="song-source"]')?.textContent).toBe(name);
    expect(container.textContent?.split(name)).toHaveLength(2);
  });

  it('shows the year inside its pill, over the year colour', () => {
    render({});
    const year = container.querySelector('[data-testid="song-year"]');
    expect(year?.textContent).toBe('2006');
    expect(year?.firstElementChild?.className).toContain('yearFill');
  });

  it('opens the year choice from the warning: "Zostaw", the MusicBrainz year or "Wpisz rok"', () => {
    render({ isChecked: true, unsure: true, proposedMusicBrainz: 2004 });
    expect(container.querySelector('[data-testid="song-year-choice"]')).toBeNull();
    act(() => button('song-source').click());
    expect(button('song-keep-year').textContent).toBe('Zostaw 2006 · CSV');
    act(() => button('song-keep-year').click());
    expect(onConfirmYear).toHaveBeenLastCalledWith(expect.objectContaining({ spotifyId: 'T1' }), 2006);
    act(() => button('song-use-musicbrainz').click());
    expect(onConfirmYear).toHaveBeenLastCalledWith(expect.objectContaining({ spotifyId: 'T1' }), 2004);
    act(() => button('song-type-year').click());
    act(() => button('song-edit').click());
    expect(onEdit).toHaveBeenCalledTimes(2);
  });

  it('warns about a song that MusicBrainz does not know: "Zostaw" or "Wpisz rok", and no other year', () => {
    render({ isChecked: true, unsure: true });
    expect(source()).toBe('MusicBrainz: brak');
    act(() => button('song-source').click());
    expect(container.querySelector('[data-testid="song-year-choice"]')?.textContent).toContain(
      'MusicBrainz nie zna tej piosenki. Zostawić rok z CSV?',
    );
    expect(button('song-use-musicbrainz')).toBeNull();
    act(() => button('song-keep-year').click());
    expect(onConfirmYear).toHaveBeenLastCalledWith(expect.objectContaining({ spotifyId: 'T1' }), 2006);
    act(() => button('song-type-year').click());
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
});
