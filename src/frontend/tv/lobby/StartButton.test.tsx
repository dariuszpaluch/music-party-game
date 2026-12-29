/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DEFAULT_SETTINGS } from '../../../shared/game';
import { HostControlsContext } from '../../hostControls/hostControls';
import { DICTIONARY } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { mount } from '../../testing/mount';
import { StartButton } from './StartButton';

jest.mock('../../shared/postAction', () => ({
  ...jest.requireActual('../../shared/postAction'),
  postAction: jest.fn(),
}));
jest.mock('../Intro', () => ({
  Intro: ({ onClose }: { onClose: () => void }) => <button data-testid="intro" onClick={onClose} />,
}));
jest.mock('./DeckLoading', () => ({ DeckLoading: () => null }));

const t = DICTIONARY.pl;

describe('a refused start', () => {
  it.each([
    ['not-connected' as const, true],
    ['deck-empty' as const, false],
  ])('%s: says why, and offers the Spotify login only when it helps', async (problem, hasLogin) => {
    jest.mocked(postAction).mockResolvedValue(problem);
    const { byTestId } = mount(
      <HostControlsContext.Provider value={{ t, sender: 'tv', game: null }}>
        <StartButton missing={[]} target={10} settings={DEFAULT_SETTINGS} onSettings={() => undefined} />
      </HostControlsContext.Provider>,
    );

    await act(async () => byTestId('start-game')?.click());
    await act(async () => byTestId('intro')?.click());

    expect(byTestId('start-problem')?.textContent).toContain(t.gameErrors[problem]);
    expect(byTestId('connect-spotify')?.textContent).toBe(hasLogin ? t.connectSpotify : undefined);
  });
});
