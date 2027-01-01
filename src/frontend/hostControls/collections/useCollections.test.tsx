/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { CollectionPickStatus } from '../../../shared/collections';
import { DICTIONARY } from '../../shared/i18n';
import { mount } from '../../testing/mount';
import { HostControlsContext } from '../hostControls';
import { CollectionPicker } from './CollectionPicker';
import { useCollections } from './useCollections';

const CODES = ['rock', 'pop', 'jazz'];

const picked = (...codes: string[]): CollectionPickStatus => ({
  folderFound: true,
  collections: CODES.map((code) => ({
    code,
    name: code,
    color: '#FFD23F',
    icon: 'vinyl',
    available: true,
    broken: false,
    cards: 10,
    allYearsConfirmed: false,
    skipped: 0,
  })),
  picked: codes,
  deckSize: codes.length * 10,
  isSpotifyNeeded: false,
  skipped: 0,
});

describe('useCollections', () => {
  const realFetch = globalThis.fetch;
  let answers: ((status: CollectionPickStatus) => Promise<void>)[];

  beforeEach(() => {
    answers = [];
    globalThis.fetch = (() =>
      new Promise((resolve) => {
        answers.push((status) => act(async () => resolve({ ok: true, json: async () => status } as Response)));
      })) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  const mountCollections = () => {
    const Collections = ({ version }: { version: string | undefined }) => (
      <CollectionPicker collections={useCollections(version)} />
    );
    const screenWith = (version: string | undefined) => (
      <HostControlsContext.Provider value={{ t: DICTIONARY.pl, sender: 'tv', game: null }}>
        <Collections version={version} />
      </HostControlsContext.Provider>
    );
    const { rerender, byTestId } = mount(screenWith(undefined));
    const tile = (code: string) => byTestId<HTMLButtonElement>(`collection-${code}`)!;

    return {
      showVersion: (version: string) => rerender(screenWith(version)),
      click: (code: string) => act(() => tile(code).click()),
      shown: () => ({
        on: CODES.filter((code) => tile(code).getAttribute('aria-pressed') === 'true'),
        locked: CODES.filter((code) => tile(code).disabled),
      }),
    };
  };

  it('reads the Collections when the view comes, and again when another screen changed them', async () => {
    const { shown, showVersion } = mountCollections();
    expect(answers).toHaveLength(0);
    showVersion('v1');
    await answers[0](picked('rock'));
    expect(shown()).toEqual({ on: ['rock'], locked: [] });

    showVersion('v2');
    await answers[1](picked('rock', 'pop'));

    expect(shown()).toEqual({ on: ['rock', 'pop'], locked: [] });
  });

  it('opens the tiles only with the saved choice on them, also when the read after it still runs', async () => {
    const { shown, showVersion, click } = mountCollections();
    showVersion('v1');
    await answers[0](picked('rock'));
    click('pop');
    showVersion('v2');
    expect(shown()).toEqual({ on: ['rock'], locked: CODES });

    await answers[1](picked('rock', 'pop'));

    expect(shown()).toEqual({ on: ['rock', 'pop'], locked: [] });
  });

  it('keeps the newer choice of another screen when the older answer comes after it', async () => {
    const { shown, showVersion, click } = mountCollections();
    showVersion('v1');
    await answers[0](picked('rock'));
    click('pop');
    showVersion('v2');

    await answers[2](picked('jazz'));
    await answers[1](picked('rock', 'pop'));

    expect(shown()).toEqual({ on: ['jazz'], locked: [] });
  });
});
