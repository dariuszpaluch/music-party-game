/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { DEFAULT_SETTINGS } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { sendHostAction } from './hostActions';
import { SettingsDialog } from './SettingsDialog';
import type { useMusic } from './useMusic';

jest.mock('./hostActions', () => ({ sendHostAction: jest.fn() }));
jest.mock('./YearsPanel', () => ({ YearsPanel: () => null }));

const t = DICTIONARY.pl;
const music = { status: null, problem: null } as unknown as ReturnType<typeof useMusic>;
let host: HTMLDivElement;
let root: Root;

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
});
beforeEach(() => {
  Object.assign(globalThis, { fetch: jest.fn(() => new Promise(() => undefined)) });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('SettingsDialog', () => {
  it('shows the refusal of a settings change', async () => {
    jest.mocked(sendHostAction).mockResolvedValue('already-started');
    act(() =>
      root.render(
        <SettingsDialog
          variant="lobby"
          target={10}
          settings={DEFAULT_SETTINGS}
          music={music}
          players={[]}
          table={null}
          onClose={() => undefined}
        />,
      ),
    );

    const voice = [...host.querySelectorAll<HTMLElement>('[role="radio"]')].find(
      ({ textContent }) => textContent === t.answerModes.voice,
    );
    await act(async () => voice?.click());

    expect(jest.mocked(sendHostAction).mock.calls).toEqual([[{ name: 'settings', answerMode: 'voice' }]]);
    expect(host.querySelector('[data-testid="game-settings-problem"]')?.textContent).toBe(
      t.gameErrors['already-started'],
    );
  });
});
