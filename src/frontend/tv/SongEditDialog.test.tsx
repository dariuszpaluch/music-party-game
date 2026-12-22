/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { SongRow } from '../../shared/songs';
import { DICTIONARY } from '../shared/i18n';
import { SongEditDialog, yearsLineOf, yearStatusOf } from './SongEditDialog';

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
const onSave = jest.fn();
const onPreview = jest.fn();
const onStopPreview = jest.fn();
const onClose = jest.fn();

const render = (song: Partial<SongRow> = {}): void =>
  act(() =>
    root.render(
      <SongEditDialog
        song={{ ...SONG, ...song }}
        canPreview
        onSave={onSave}
        onPreview={onPreview}
        onStopPreview={onStopPreview}
        onClose={onClose}
      />,
    ),
  );
const el = (testId: string): HTMLElement | null => container.querySelector(`[data-testid="${testId}"]`);
const click = (testId: string): void => act(() => el(testId)!.click());
const type = (testId: string, value: string): void =>
  act(() => {
    const input = el(testId) as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('year status and years line', () => {
  it('says a typed or confirmed year is confirmed, and warns about an Unsure year', () => {
    expect(yearStatusOf(SONG, '1997')).toBe('unsure');
    expect(yearStatusOf(SONG, '1995')).toBe('confirmed');
    expect(yearStatusOf({ ...SONG, unsure: false, source: 'confirmed' }, '1997')).toBe('confirmed');
    expect(yearStatusOf({ ...SONG, unsure: false }, '1997')).toBeNull();
  });

  it('gives the Collection year and the Proposed year for an Unsure year only', () => {
    expect(yearsLineOf(DICTIONARY.pl, SONG)).toBe('Kolekcja: 1997 · MusicBrainz: 1995');
    expect(yearsLineOf(DICTIONARY.pl, { ...SONG, proposedMusicBrainz: undefined })).toBe(
      'Kolekcja: 1997 · MusicBrainz: brak',
    );
    expect(yearsLineOf(DICTIONARY.pl, { ...SONG, unsure: false })).toBe('');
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

  it('offers the MusicBrainz year of an Unsure year and saves the year the host chose', async () => {
    render();
    expect(el('song-edit-status')!.dataset.status).toBe('unsure');
    click('song-edit-use-mb');
    expect(el('song-edit-status')!.dataset.status).toBe('confirmed');
    await act(async () => click('song-edit-save'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ spotifyId: 'T1' }), {
      title: 'Newer Song',
      artist: 'Newer',
      year: 1995,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('has no MusicBrainz year button for a song without an Unsure year, or without a Proposed year', () => {
    render({ unsure: false });
    expect(el('song-edit-use-mb')).toBeNull();
    render({ proposedMusicBrainz: undefined });
    expect(el('song-edit-use-mb')).toBeNull();
    expect(el('song-edit-status')!.textContent).toBe('niepewny rok');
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

  it('spins the cover record while the preview plays', async () => {
    render({ unsure: false });
    await act(async () => click('song-edit-listen'));
    expect(onPreview).toHaveBeenCalled();
    expect(el('song-edit-cover')!.dataset.spinning).toBe('true');
    await act(async () => click('song-edit-listen'));
    expect(onStopPreview).toHaveBeenCalled();
    expect(el('song-edit-cover')!.dataset.spinning).toBe('false');
  });
});
