/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { SongRow } from '../../shared/songs';
import { DICTIONARY } from '../shared/i18n';
import { reasonLineOf, SongEditDialog, yearStatusOf } from './SongEditDialog';

const SONG: SongRow = {
  spotifyId: 'T1',
  title: 'Newer Song',
  artist: 'Newer',
  year: 1997,
  collectionYear: 1997,
  originalYear: 1995,
  reason: 'later-than-collection',
  conflict: true,
  source: 'spotify',
  unsure: true,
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

describe('year status and reason line', () => {
  it('says conflict until the MusicBrainz year or the box settles it', () => {
    expect(yearStatusOf(SONG, '1997', false)).toBe('conflict');
    expect(yearStatusOf(SONG, '1995', false)).toBe('musicbrainz');
    expect(yearStatusOf(SONG, '1997', true)).toBe('fixed');
  });

  it('says MusicBrainz for the MusicBrainz year even with the box ticked, like the server', () => {
    expect(yearStatusOf(SONG, '1995', true)).toBe('musicbrainz');
    expect(yearStatusOf({ ...SONG, conflict: false, unsure: false, source: 'fixed' }, '1995', true)).toBe(
      'musicbrainz',
    );
  });

  it('says what is known of a year that is not in conflict', () => {
    const base = { ...SONG, conflict: false, unsure: false };
    expect(yearStatusOf({ ...base, source: 'musicbrainz' }, '1997', false)).toBe('musicbrainz');
    expect(yearStatusOf({ ...base, source: 'fixed' }, '1997', false)).toBe('fixed');
    expect(yearStatusOf({ ...base, source: 'spotify' }, '1997', false)).toBeNull();
    expect(yearStatusOf({ ...base, source: 'spotify' }, '1980', false)).toBe('fixed');
  });

  it('gives both years and the reason for an unsure year only', () => {
    expect(reasonLineOf(DICTIONARY.pl, SONG)).toBe(
      'Kolekcja 1997, MusicBrainz 1995 · Rok z MusicBrainz jest późniejszy niż rok z kolekcji',
    );
    expect(reasonLineOf(DICTIONARY.pl, { ...SONG, originalYear: undefined, reason: 'no-match' })).toBe(
      'Brak dopasowania w MusicBrainz',
    );
    expect(reasonLineOf(DICTIONARY.pl, { ...SONG, unsure: false })).toBe('');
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

  it('blocks the first save of a conflict, and the MusicBrainz year unblocks it', async () => {
    render();
    expect(el('song-edit-status')!.dataset.status).toBe('conflict');
    await act(async () => click('song-edit-save'));
    expect(onSave).not.toHaveBeenCalled();
    expect(el('song-edit-blocked')!.textContent).toContain('Nie można zapisać: rok ma konflikt.');
    expect((el('song-edit-save') as HTMLButtonElement).disabled).toBe(true);
    click('song-edit-use-mb');
    expect(el('song-edit-blocked')).toBeNull();
    await act(async () => click('song-edit-save'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ spotifyId: 'T1' }), {
      title: 'Newer Song',
      artist: 'Newer',
      year: 1995,
      confirmed: false,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the block when the server refuses a year the dialog did not know to be in conflict', async () => {
    const stale = { conflict: false, originalYear: undefined, unsure: false };
    render(stale);
    onSave.mockResolvedValueOnce('conflict');
    await act(async () => click('song-edit-save'));
    expect(el('song-edit-blocked')).not.toBeNull();
    expect((el('song-edit-save') as HTMLButtonElement).disabled).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    render();
    expect(el('song-edit-use-mb')).not.toBeNull();
    click('song-edit-use-mb');
    expect(el('song-edit-blocked')).toBeNull();
  });

  it('moves the focus to the MusicBrainz year button when the save is blocked', async () => {
    render();
    el('song-edit-save')!.focus();
    await act(async () => click('song-edit-save'));
    expect(document.activeElement).toBe(el('song-edit-use-mb'));
  });

  it('shows "Zapisuję…" on the save button while it saves', async () => {
    render({ conflict: false, unsure: false });
    let finish: (value: null) => void = () => undefined;
    onSave.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await act(async () => click('song-edit-save'));
    expect(el('song-edit-save')!.textContent).toContain('Zapisuję…');
    await act(async () => finish(null));
  });

  it('the "Potwierdź dane" box unblocks a conflict and is sent along', async () => {
    render();
    await act(async () => click('song-edit-save'));
    expect(el('song-edit-blocked')).not.toBeNull();
    click('song-edit-confirm');
    expect(el('song-edit-blocked')).toBeNull();
    expect(el('song-edit-status')!.dataset.status).toBe('fixed');
    await act(async () => click('song-edit-save'));
    expect(onSave).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ year: 1997, confirmed: true }));
  });

  it('checks the text and the year before it asks the server', async () => {
    render({ conflict: false, unsure: false });
    type('song-edit-title', '  ');
    await act(async () => click('song-edit-save'));
    expect(el('song-edit-error')!.textContent).toBe('Wpisz tytuł i wykonawcę.');
    type('song-edit-title', 'Nowy');
    type('song-edit-year', '1850');
    await act(async () => click('song-edit-save'));
    expect(el('song-edit-error')!.textContent).toBe('Rok musi być liczbą od 1900 do 2100.');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('blocks when the server still refuses the year, and the cover record spins while the preview plays', async () => {
    render({ conflict: false, unsure: false });
    onSave.mockResolvedValueOnce('conflict');
    await act(async () => click('song-edit-save'));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => click('song-edit-listen'));
    expect(onPreview).toHaveBeenCalled();
    expect(el('song-edit-cover')!.dataset.spinning).toBe('true');
    await act(async () => click('song-edit-listen'));
    expect(onStopPreview).toHaveBeenCalled();
    expect(el('song-edit-cover')!.dataset.spinning).toBe('false');
  });
});
