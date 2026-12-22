/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { SongRow } from '../../shared/songs';
import { SongEditDialog, yearChipOf } from './SongEditDialog';
import type { CheckState } from './SongListRow';

const SONG: SongRow = {
  spotifyId: 'T1',
  title: 'Newer Song',
  artist: 'Newer',
  year: 1997,
  proposedMusicBrainz: 1995,
  source: 'csv',
  unsure: true,
  isChecked: true,
  collections: ['fx-mixed'],
  switchedOn: true,
};

let container: HTMLDivElement;
let root: Root;
const onCheck = jest.fn();
const onSave = jest.fn();
const onPreview = jest.fn();
const onStopPreview = jest.fn();
const onClose = jest.fn();

const render = (song: Partial<SongRow> = {}, check: CheckState = 'idle', checkProblem?: string): void =>
  act(() =>
    root.render(
      <SongEditDialog
        song={{ ...SONG, ...song }}
        canPreview
        check={check}
        checkProblem={checkProblem}
        onCheck={onCheck}
        onSave={onSave}
        onPreview={onPreview}
        onStopPreview={onStopPreview}
        onClose={onClose}
      />,
    ),
  );
const el = (testId: string): HTMLElement | null => container.querySelector(`[data-testid="${testId}"]`);
const click = (testId: string): void => act(() => el(testId)!.click());
const choiceButtons = (): HTMLButtonElement[] => [
  ...container.querySelectorAll<HTMLButtonElement>('[data-testid="song-year-choice"] button'),
];
const choices = (): (string | null)[] => choiceButtons().map(({ textContent }) => textContent);
const pressed = (): (string | null)[] =>
  choiceButtons()
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map(({ textContent }) => textContent);
const type = (testId: string, value: string): void =>
  act(() => {
    const input = el(testId) as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('year chip', () => {
  it('says a typed or confirmed year is confirmed, and warns about an Unsure year', () => {
    expect(yearChipOf(SONG, '1997')).toBe('unsure');
    expect(yearChipOf(SONG, '1995')).toBe('confirmed');
    expect(yearChipOf({ ...SONG, unsure: false, source: 'confirmed' }, '1997')).toBe('confirmed');
    expect(yearChipOf({ ...SONG, unsure: false }, '1997')).toBeNull();
  });
});

describe('SongEditDialog', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  });
  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    jest.clearAllMocks();
    onSave.mockResolvedValue(null);
    onPreview.mockResolvedValue(null);
    onStopPreview.mockResolvedValue(null);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('offers the same years as the Song list, and saves the one that the host chose', async () => {
    render({ proposedAi: 1993 });
    expect(choices()).toEqual(['Zostaw 1997 · CSV', '1995 · MusicBrainz', '1993 · AI']);
    expect(pressed()).toEqual([]);
    expect(el('song-edit-status')!.dataset.status).toBe('unsure');
    act(() => choiceButtons()[2].click());
    expect(pressed()).toEqual(['1993 · AI']);
    expect((el('song-edit-year') as HTMLInputElement).value).toBe('1993');
    expect(el('song-edit-status')!.dataset.status).toBe('confirmed');
    await act(async () => click('song-edit-save'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ spotifyId: 'T1' }), {
      title: 'Newer Song',
      artist: 'Newer',
      year: 1993,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('follows a new year of the song until the host types or chooses one', async () => {
    render({ year: 2004 });
    type('song-edit-title', 'Nowy');
    render({ year: 1973, unsure: false, source: 'auto-confirmed' });
    expect((el('song-edit-year') as HTMLInputElement).value).toBe('1973');
    await act(async () => click('song-edit-save'));
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ year: 1973 }), {
      title: 'Nowy',
      artist: 'Newer',
      year: 1973,
    });

    type('song-edit-year', '1980');
    render({ year: 1990 });
    expect((el('song-edit-year') as HTMLInputElement).value).toBe('1980');
  });

  it('keeps the year that the host chose with a button when the song gets another year', () => {
    render();
    act(() => choiceButtons()[0].click());
    render({ year: 1973 });
    expect((el('song-edit-year') as HTMLInputElement).value).toBe('1997');
  });

  it('"Zostaw" shows the Collection year as chosen, also after another choice', () => {
    render();
    act(() => choiceButtons()[1].click());
    act(() => choiceButtons()[0].click());
    expect(pressed()).toEqual(['Zostaw 1997 · CSV']);
    expect((el('song-edit-year') as HTMLInputElement).value).toBe('1997');
    expect(el('song-edit-status')!.dataset.status).toBe('confirmed');
  });

  it('shows an unknown AI answer as text, and no choices for a song without an Unsure year', () => {
    render({ proposedAi: 'unknown' });
    expect(choices()).toEqual(['Zostaw 1997 · CSV', '1995 · MusicBrainz']);
    expect(el('song-year-choice')!.textContent).toContain('AI: nie zna roku');
    render({ unsure: false });
    expect(el('song-year-choice')).toBeNull();
  });

  it('checks the year of the song, and then shows the years that came back', () => {
    render({ unsure: false, isChecked: false, proposedMusicBrainz: undefined });
    expect(el('song-found-years')).toBeNull();
    click('song-check');
    expect(onCheck).toHaveBeenCalledWith(expect.objectContaining({ spotifyId: 'T1' }));
    render({ unsure: false, isChecked: false, proposedMusicBrainz: undefined }, 'checking');
    expect((el('song-check') as HTMLButtonElement).disabled).toBe(true);
    render({ unsure: false, source: 'auto-confirmed', year: 1995, proposedAi: 1995 });
    expect(el('song-check')).toBeNull();
    expect(el('song-found-years')!.textContent).toBe('MusicBrainz 1995 · AI 1995');
    expect((el('song-edit-year') as HTMLInputElement).value).toBe('1995');
  });

  it('says why the check stopped, but only for a check that started here', () => {
    render({}, 'idle', 'AI nie odpowiada');
    expect(el('song-edit-check-problem')).toBeNull();
    click('song-check');
    expect(el('song-edit-check-problem')!.textContent).toBe('AI nie odpowiada');
  });

  it('shows the reason of a refused save and stays open', async () => {
    render({ unsure: false });
    onSave.mockResolvedValueOnce('Nie zapisano roku: folder z plikami CSV jest tylko do odczytu. Rok się nie zmienił.');
    await act(async () => click('song-edit-save'));
    expect(el('song-edit-error')!.textContent).toContain('tylko do odczytu');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows "Zapisuję…" on the save button while it saves', async () => {
    render({ unsure: false });
    let finish: (value: null) => void = () => undefined;
    onSave.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await act(async () => click('song-edit-save'));
    expect(el('song-edit-save')!.textContent).toContain('Zapisuję…');
    await act(async () => finish(null));
  });

  it('checks the text and the year before it asks the server', async () => {
    render({ unsure: false });
    type('song-edit-title', '  ');
    await act(async () => click('song-edit-save'));
    expect(el('song-edit-error')!.textContent).toBe('Wpisz tytuł i wykonawcę.');
    type('song-edit-title', 'Nowy');
    type('song-edit-year', '1850');
    await act(async () => click('song-edit-save'));
    expect(el('song-edit-error')!.textContent).toBe('Rok musi być liczbą od 1900 do 2100.');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('"Anuluj" closes the editor and saves nothing', async () => {
    render();
    type('song-edit-title', 'Nowy');
    type('song-edit-year', '1980');
    expect(el('song-edit-cancel')!.textContent).toBe('Anuluj');
    await act(async () => click('song-edit-cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('spins the cover record while the preview plays', async () => {
    render({ unsure: false });
    expect(el('song-edit-cover')!.dataset.spinning).toBe('false');
    await act(async () => click('song-edit-listen'));
    expect(onPreview).toHaveBeenCalled();
    expect(el('song-edit-cover')!.dataset.spinning).toBe('true');
    await act(async () => click('song-edit-listen'));
    expect(onStopPreview).toHaveBeenCalled();
    expect(el('song-edit-cover')!.dataset.spinning).toBe('false');
  });
});
