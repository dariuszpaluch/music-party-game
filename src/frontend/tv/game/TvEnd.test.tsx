/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { PublicPlayer } from '../../../shared/game';
import { HostControlsContext } from '../../hostControls/hostControls';
import { DICTIONARY } from '../../shared/i18n';
import { tvHost } from '../tvHost';
import { TvEnd } from './TvEnd';

const playerWith = (id: string, name: string, cardCount: number): PublicPlayer => ({
  id,
  name,
  color: '#fff',
  avatar: 'avatar-1',
  phone: true,
  tokens: 2,
  timeline: Array.from({ length: cardCount }, () => ({
    title: 'Song',
    artist: 'Band',
    year: 1980,
  })),
  stats: { steals: 0, right: 0 },
});

let container: HTMLDivElement;
let root: Root;

describe('TvEnd with a shared 1st place', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    container = document.createElement('div');
    root = createRoot(container);
    act(() =>
      root.render(
        <HostControlsContext.Provider value={{ t: DICTIONARY.pl, sender: tvHost }}>
          <TvEnd
            players={[playerWith('p1', 'Ola', 10), playerWith('p2', 'Tomek', 10), playerWith('p3', 'Marta', 8)]}
            standings={[
              { playerId: 'p1', place: 1 },
              { playerId: 'p2', place: 1 },
              { playerId: 'p3', place: 3 },
            ]}
            rounds={9}
            turnSkip={[]}
            undo={null}
            lastSong={null}
          />
        </HostControlsContext.Provider>,
      ),
    );
  });

  afterEach(() => act(() => root.unmount()));

  const all = (testId: string): HTMLElement[] => [
    ...container.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
  ];

  it('gives the tied player a gold record and the 3rd place a bronze one', () => {
    const runners = all('end-runner');
    expect(runners.map((runner) => runner.dataset.medal)).toEqual(['gold', 'bronze']);
    expect(runners.map((runner) => runner.querySelector('.award')?.textContent)).toEqual([
      'Złota płyta',
      'Brązowa płyta',
    ]);
    expect(runners.map((runner) => runner.querySelector('.runnerName')?.textContent)).toEqual(['Tomek', 'Marta']);
  });

  it('keeps the real places on the cards and in the hit list', () => {
    expect(all('end-winner').map((card) => card.dataset.place)).toEqual(['1']);
    expect(all('end-runner').map((card) => card.dataset.place)).toEqual(['1', '3']);
    expect(all('end-row').map((row) => row.dataset.place)).toEqual(['1', '1', '3']);
    expect(all('end-row').map((row) => row.querySelector('.place')?.textContent)).toEqual(['1', '1', '3']);
  });
});
