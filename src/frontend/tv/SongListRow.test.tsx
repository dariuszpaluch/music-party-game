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
        canConfirmYear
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
const choiceButtons = (): HTMLButtonElement[] => [
  ...container.querySelectorAll<HTMLButtonElement>('[data-testid="song-year-choice"] button'),
];
const choices = (): (string | null)[] => choiceButtons().map(({ textContent }) => textContent);
const choice = (name: string): HTMLButtonElement => choiceButtons().find(({ textContent }) => textContent === name)!;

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
    expect(source()).toBe('');
    expect(button('song-check').textContent).toBe('Sprawdź');
    act(() => button('song-check').click());
    expect(onCheck).toHaveBeenCalledWith(expect.objectContaining({ spotifyId: 'T1' }));
  });

  it('offers "Ponów" for a checked song and for an unsure one', () => {
    render({ isChecked: true });
    expect(source()).toBe('');
    expect(button('song-check').textContent).toBe('Ponów');
    render({ isChecked: true, unsure: true, proposedMusicBrainz: 2004 });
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

  it('shows an auto-confirmed song as checked, with no warning, and offers "Ponów"', () => {
    render({ source: 'auto-confirmed', isChecked: true });
    expect(source()).toBe('auto confirm');
    expect(button('song-check').textContent).toBe('Ponów');
  });

  it('names the year source once, in "Status roku", and has no check button for a Confirmed year', () => {
    const name = 'potwierdzony';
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

  it('shows the Collection year and each Proposed year with its source, and one click chooses the year', () => {
    render({ isChecked: true, unsure: true, proposedMusicBrainz: 2004, proposedAi: 2001 });
    expect(choices()).toEqual(['Zostaw 2006 · CSV', '2004 · MusicBrainz', '2001 · AI', 'Wpisz rok']);
    act(() => choice('Zostaw 2006 · CSV').click());
    act(() => choice('2004 · MusicBrainz').click());
    act(() => choice('2001 · AI').click());
    expect(onConfirmYear.mock.calls.map(([{ spotifyId }, year]) => [spotifyId, year])).toEqual([
      ['T1', 2006],
      ['T1', 2004],
      ['T1', 2001],
    ]);
    act(() => choice('Wpisz rok').click());
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it.each<[string, Partial<SongRow>, string[]]>([
    [
      'the same year from both',
      { proposedMusicBrainz: 2004, proposedAi: 2004 },
      ['Zostaw 2006 · CSV', '2004 · MusicBrainz + AI', 'Wpisz rok'],
    ],
    [
      'an AI year that is the Collection year',
      { proposedMusicBrainz: 2004, proposedAi: 2006 },
      ['Zostaw 2006 · CSV + AI', '2004 · MusicBrainz', 'Wpisz rok'],
    ],
    ['no AI answer', { proposedMusicBrainz: 2004 }, ['Zostaw 2006 · CSV', '2004 · MusicBrainz', 'Wpisz rok']],
  ])('has one button for each year: %s', (_, proposed, expected) => {
    render({ isChecked: true, unsure: true, ...proposed });
    expect(choices()).toEqual(expected);
    expect(container.querySelector('[data-testid="song-year-choice"]')!.textContent).toBe(expected.join(''));
  });

  it('shows no match and an unknown AI answer as text, not as a button', () => {
    render({ isChecked: true, unsure: true, proposedAi: 'unknown' });
    expect(choices()).toEqual(['Zostaw 2006 · CSV', 'Wpisz rok']);
    const text = container.querySelector('[data-testid="song-year-choice"]')!.textContent;
    expect(text).toContain('MusicBrainz: brak');
    expect(text).toContain('AI: nie zna roku');
  });

  it.each<[string, Partial<SongRow>, string | undefined]>([
    ['MusicBrainz confirmed the year', { source: 'auto-confirmed' }, 'MusicBrainz 2006 · AI: nie pytano'],
    ['AI agreed with MusicBrainz', { source: 'auto-confirmed', proposedAi: 2006 }, 'MusicBrainz 2006 · AI 2006'],
    [
      'the host chose the year',
      { source: 'confirmed', proposedMusicBrainz: 2004, proposedAi: 2001 },
      'MusicBrainz 2004 · AI 2001',
    ],
    [
      'AI did not know the year',
      { source: 'confirmed', proposedMusicBrainz: 2004, proposedAi: 'unknown' },
      'MusicBrainz 2004 · AI: brak',
    ],
    ['not checked', {}, undefined],
    ['an Unsure year, which has buttons', { unsure: true, proposedMusicBrainz: 2004 }, undefined],
  ])('shows the years of MusicBrainz and AI: %s', (_, song, expected) => {
    render(song);
    expect(container.querySelector('[data-testid="song-found-years"]')?.textContent).toBe(expected);
  });

  it('has no warning and no year choice for a Confirmed year, also when the file keeps the Proposed years', () => {
    render({ source: 'confirmed', proposedMusicBrainz: 2004, proposedAi: 2001 });
    expect(source()).toBe('potwierdzony');
    expect(container.querySelector('[data-testid="song-year-choice"]')).toBeNull();
  });
});
