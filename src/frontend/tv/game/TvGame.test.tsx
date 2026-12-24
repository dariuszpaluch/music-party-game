/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DEFAULT_SETTINGS } from '../../../shared/game';
import { HostControlsContext } from '../../hostControls/hostControls';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { mount } from '../../testing/mount';
import { makeReveal, makeTable, makeTurn, makeTvPlayer } from '../../testing/viewFixtures';
import { tvHost } from '../tvHost';
import type { GameView } from './mainScreen';
import { TvGame } from './TvGame';

jest.mock('./useFlip', () => ({ useFlip: () => undefined }));
jest.mock('../tvHost', () => ({ tvHost: { send: jest.fn() } }));
jest.mock('../useMusic', () => ({ useMusic: () => ({ status: undefined }) }));

const send = jest.mocked(tvHost.send);

const reveal = makeReveal({
  turnId: 'turn-1',
  answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
});
const view: GameView = {
  phase: 'playing',
  undo: null,
  players: [makeTvPlayer({ id: 'Kasia' }), makeTvPlayer({ id: 'Ola' })],
  table: makeTable({ turn: makeTurn({ step: 'revealed', position: 0, reveal }) }),
  turnId: 'turn-1',
  problem: null,
  songDurationMs: null,
  revealedSpotifyId: null,
  target: 10,
  settings: DEFAULT_SETTINGS,
  standings: null,
  next: { kind: 'turn', playerId: 'Ola' },
};

describe('the reason of a refused Verdict', () => {
  it('stays when the host clicks the locked pause button, and goes away with the next host action that is sent', async () => {
    let answerSeek = (_refused: GameProblem | null): void => undefined;
    send.mockImplementation(async ({ name }) => (name === 'verdict' ? 'stale-turn' : null));
    send.mockReturnValueOnce(new Promise((resolve) => (answerSeek = resolve)));
    const { byTestId } = mount(
      <HostControlsContext.Provider value={{ t: DICTIONARY.pl, sender: tvHost }}>
        <TvGame view={view} />
      </HostControlsContext.Provider>,
    );
    const click = (testId: string): Promise<void> => act(async () => byTestId(testId)?.click());
    const sentNames = (): string[] => send.mock.calls.map(([{ name }]) => name);

    await click('seek-forward');
    await click('verdict-give');
    await click('pause-toggle');

    expect(sentNames()).toEqual(['seek', 'verdict']);
    expect(byTestId('next-problem')?.textContent).toBe(DICTIONARY.pl.gameErrors['stale-turn']);

    await act(async () => answerSeek(null));
    await click('pause-toggle');

    expect(sentNames()).toEqual(['seek', 'verdict', 'pause']);
    expect(byTestId('next-problem')).toBeNull();
  });
});
