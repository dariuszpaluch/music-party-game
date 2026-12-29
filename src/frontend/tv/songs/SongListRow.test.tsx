/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { SongRow } from '../../../shared/songs';
import { DICTIONARY, type Lang } from '../../shared/i18n';
import { ICONS } from '../../shared/lucide';
import { mount, type Mounted } from '../../testing/mount';
import { TvLangContext } from '../tvLang';
import type { CheckState } from './CheckCell';
import { SongListRow } from './SongListRow';

const SONG: SongRow = {
  songId: 'T1',
  title: 'Baśka',
  artist: 'Wilki',
  year: 2006,
  source: 'csv',
  unsure: false,
  isChecked: false,
  collections: ['fx-mixed'],
  switchedOn: true,
};

let screen: Mounted;
const onCheck = jest.fn();
const onEdit = jest.fn();
const onConfirmYear = jest.fn();

const render = (song: Partial<SongRow>, check: CheckState = 'idle', lang: Lang = 'pl'): void =>
  screen.rerender(
    <TvLangContext value={{ lang, setLang: () => undefined }}>
      <SongListRow
        song={{ ...SONG, ...song }}
        collectionName="Mixed"
        check={check}
        isSelected={false}
        canConfirmYear
        onSelect={jest.fn()}
        onToggle={jest.fn()}
        onPreview={jest.fn()}
        onCheck={onCheck}
        onEdit={onEdit}
        onConfirmYear={onConfirmYear}
      />
    </TvLangContext>,
  );
const button = (testId: string): HTMLButtonElement => screen.byTestId<HTMLButtonElement>(testId)!;

const expectIconButton = (name: string, icon: keyof typeof ICONS): void => {
  const check = button('song-check');
  expect(check.textContent).toBe('');
  expect([check.getAttribute('aria-label'), check.title]).toEqual([name, name]);
  const drawing = document.createElement('div');
  drawing.innerHTML = `<svg>${ICONS[icon]}</svg>`;
  expect(check.querySelector('svg')!.innerHTML).toBe(drawing.firstElementChild!.innerHTML);
};

const source = (): string => screen.byTestId('song-source')!.textContent!;

const choiceButtons = (): HTMLButtonElement[] => [
  ...screen.container.querySelectorAll<HTMLButtonElement>('[data-testid="song-year-choice"] button'),
];
const choices = (): (string | null)[] => choiceButtons().map(({ textContent }) => textContent);
const choice = (name: string): HTMLButtonElement => choiceButtons().find(({ textContent }) => textContent === name)!;

describe('SongListRow', () => {
  beforeEach(() => {
    screen = mount(null);
    jest.clearAllMocks();
  });

  it('offers a check with only an icon for an unchecked song, and queues the song on click', () => {
    render({});
    expect(source()).toBe('');
    expectIconButton('Sprawdź rok: Baśka', 'calendar-search');
    act(() => button('song-check').click());
    expect(onCheck).toHaveBeenCalledWith(expect.objectContaining({ songId: 'T1' }));
  });

  it('offers to check an unsure song again', () => {
    render({ isChecked: true, unsure: true, proposedMusicBrainz: 2004 });
    expect(source()).toBe('niepewny');
    expectIconButton('Sprawdź ponownie rok: Baśka', 'rotate-ccw');
  });

  it('disables the button while the song is checked or waits, and says so', () => {
    render({}, 'checking');
    expect(source()).toBe('Sprawdzam…');
    expect(button('song-check').disabled).toBe(true);
    render({}, 'queued');
    expect(source()).toBe('W kolejce');
    expect(button('song-check').disabled).toBe(true);
  });

  it('shows an auto-confirmed song as checked, with no warning and no check button', () => {
    render({ source: 'auto-confirmed', isChecked: true });
    expect(source()).toBe('auto confirm');
    expect(button('song-check')).toBeNull();
  });

  it('says that a year comes from the tags, in both languages, and offers a check as for a Spotify year', () => {
    render({ source: 'tags' });
    expect(source()).toBe('z tagów pliku');
    expect(button('song-check')).not.toBeNull();
    expect(DICTIONARY.en.songsSources.tags).toBe('from file tags');
  });

  it('names the year source once, in "Status roku", and has no check button for a Confirmed year', () => {
    const name = 'potwierdzony';
    render({ source: 'confirmed' });
    expect(screen.byTestId('song-check')).toBeNull();
    expect(screen.byTestId('song-source')?.textContent).toBe(name);
    expect(screen.container.textContent?.split(name)).toHaveLength(2);
  });

  it('shows the year inside its pill, over the year colour', () => {
    render({});
    const year = screen.byTestId('song-year');
    expect(year?.textContent).toBe('2006');
    expect(year?.firstElementChild?.className).toContain('yearFill');
  });

  it('shows the Collection year and each Proposed year with its source, and one click chooses the year', () => {
    render({ isChecked: true, unsure: true, proposedMusicBrainz: 2004, proposedAi: 2001 });
    expect(choices()).toEqual(['Zostaw 2006 · CSV', '2004 · MusicBrainz', '2001 · AI', 'Wpisz rok']);
    act(() => choice('Zostaw 2006 · CSV').click());
    act(() => choice('2004 · MusicBrainz').click());
    act(() => choice('2001 · AI').click());
    expect(onConfirmYear.mock.calls.map(([{ songId }, year]) => [songId, year])).toEqual([
      ['T1', 2006],
      ['T1', 2004],
      ['T1', 2001],
    ]);
    act(() => choice('Wpisz rok').click());
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('shows the year of the game, and keeps the Collection year as a choice', () => {
    render({ isChecked: true, unsure: true, year: 2004, collectionYear: 2006, proposedMusicBrainz: 2004 });
    expect(screen.byTestId('song-year')?.textContent).toBe('2004');
    expect(choices()).toEqual(['Zostaw 2006 · CSV', '2004 · MusicBrainz', 'Wpisz rok']);
    act(() => choice('Zostaw 2006 · CSV').click());
    expect(onConfirmYear).toHaveBeenLastCalledWith(expect.objectContaining({ songId: 'T1' }), 2006);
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
    expect(screen.byTestId('song-year-choice')!.textContent).toBe(expected.join(''));
  });

  it('shows no match and an unknown AI answer as text, not as a button', () => {
    render({ isChecked: true, unsure: true, proposedAi: 'unknown' });
    expect(choices()).toEqual(['Zostaw 2006 · CSV', 'Wpisz rok']);
    const text = screen.byTestId('song-year-choice')!.textContent;
    expect(text).toContain('MusicBrainz: brak');
    expect(text).toContain('AI: nie zna roku');
  });

  it.each<[string, Partial<SongRow>, string[]]>([
    ['a year', { year: 1967, collectionYear: 2008, proposedAi: 1967 }, ['Zostaw 2008 · CSV', '1967 · AI', 'Wpisz rok']],
    ['`unknown`', { year: 2008, proposedAi: 'unknown' }, ['Zostaw 2008 · CSV', 'Wpisz rok']],
  ])('says that MusicBrainz did not answer yet, next to the AI answer: %s', (_, song, expected) => {
    render({ isChecked: true, unsure: true, proposedMusicBrainz: 'pending', ...song }, 'queued');
    expect(choices()).toEqual(expected);
    const text = screen.byTestId('song-year-choice')!.textContent;
    expect(text).toContain('MusicBrainz: czeka');
    expect(text).not.toContain('MusicBrainz: brak');
    expect(text!.includes('AI: nie zna roku')).toBe(song.proposedAi === 'unknown');
  });

  it('says in English that MusicBrainz did not answer yet', () => {
    render({ isChecked: true, unsure: true, proposedMusicBrainz: 'pending', proposedAi: 1967 }, 'queued', 'en');
    expect(screen.byTestId('song-year-choice')!.textContent).toContain('MusicBrainz: waiting');
  });

  it.each<[string, Partial<SongRow>, string | undefined]>([
    ['a `pending` left by hand is no year', { source: 'confirmed', proposedMusicBrainz: 'pending' }, undefined],
    ['MusicBrainz confirmed the year', { source: 'auto-confirmed' }, 'MusicBrainz 2006 · AI: nie pytano'],
    ['AI confirmed the year, alone or with MusicBrainz', { source: 'auto-confirmed', proposedAi: 2006 }, 'AI 2006'],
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
    expect(screen.byTestId('song-found-years')?.textContent).toBe(expected);
  });

  it('has no warning and no year choice for a Confirmed year, also when the file keeps the Proposed years', () => {
    render({ source: 'confirmed', proposedMusicBrainz: 2004, proposedAi: 2001 });
    expect(source()).toBe('potwierdzony');
    expect(screen.byTestId('song-year-choice')).toBeNull();
  });
});
