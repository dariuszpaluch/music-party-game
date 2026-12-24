/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { ActionResult } from '../shared/useAction';
import { mount } from '../testing/mount';
import { PlayerKeyContext, usePlayerActions, type PlayerActions } from './usePlayerActions';

/** Never called: the typecheck of the tests fails when one of these lines compiles. */
export const wrongCalls = (actions: PlayerActions): void => {
  // @ts-expect-error a wrong name
  void actions.selct({ position: 1 });
  // @ts-expect-error a wrong field
  void actions.select({ positon: 1 });
  // @ts-expect-error a field of another Move
  void actions.skip({ position: 1 });
};

let fetchMock: jest.Mock;
beforeEach(() => {
  fetchMock = jest.fn().mockResolvedValue({ ok: true });
  Object.assign(globalThis, { fetch: fetchMock });
});

const mountActions = (): (() => ReturnType<typeof usePlayerActions>) => {
  let player: ReturnType<typeof usePlayerActions> | undefined;

  const Probe = () => {
    player = usePlayerActions();

    return null;
  };

  mount(
    <PlayerKeyContext.Provider value="key-1">
      <Probe />
    </PlayerKeyContext.Provider>,
  );

  return () => player!;
};

const resultOf = async (send: () => Promise<ActionResult>): Promise<ActionResult> => {
  let result: ActionResult | undefined;
  await act(async () => {
    result = await send();
  });

  return result!;
};

describe('the player actions', () => {
  it.each<[string, (actions: PlayerActions) => Promise<ActionResult>, string, object]>([
    ['select', (actions) => actions.select({ position: 2 }), '/api/player/select', { position: 2 }],
    ['confirm', (actions) => actions.confirm({ position: 1 }), '/api/player/confirm', { position: 1 }],
    ['ask', (actions) => actions.ask({ knows: true }), '/api/player/ask', { knows: true }],
    [
      'answer',
      (actions) =>
        actions.answer({
          position: 0,
          title: 'Hey Jude',
          artist: 'The Beatles',
          mode: 'type',
        }),
      '/api/player/answer',
      { position: 0, title: 'Hey Jude', artist: 'The Beatles', mode: 'type' },
    ],
    ['claimSteal', (actions) => actions.claimSteal(), '/api/player/steal/claim', {}],
    ['pass', (actions) => actions.pass(), '/api/player/steal/pass', {}],
    ['confirmSteal', (actions) => actions.confirmSteal({ position: 3 }), '/api/player/steal', { position: 3 }],
    ['skip', (actions) => actions.skip(), '/api/player/skip', {}],
    ['trade', (actions) => actions.trade(), '/api/player/trade', {}],
  ])('sends %s to its route with the Player key', async (_name, send, url, body) => {
    const player = mountActions();

    await expect(resultOf(() => send(player().actions))).resolves.toBe('accepted');

    expect(fetchMock).toHaveBeenCalledWith(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Player-Key': 'key-1',
      },
      body: JSON.stringify(body),
    });
  });

  it('gives `refused` and keeps the code of the server until it is cleared', async () => {
    const player = mountActions();
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'no-tokens' }),
    });

    await expect(resultOf(() => player().actions.skip())).resolves.toBe('refused');
    expect(player().problem).toBe('no-tokens');

    act(() => player().clearProblem());
    expect(player().problem).toBeNull();
  });

  it('gives `busy` and sends nothing while an action is in flight, but sends every Selection', async () => {
    const player = mountActions();
    fetchMock.mockImplementation(() => new Promise(() => undefined));

    await act(async () => void player().actions.confirm({ position: 1 }));
    expect(player().sending).toBe(true);
    await expect(resultOf(() => player().actions.trade())).resolves.toBe('busy');
    await act(async () => {
      void player().actions.select({ position: 0 });
      void player().actions.select({ position: 2 });
    });

    expect(fetchMock.mock.calls.map(([url, { body }]) => [url, JSON.parse(body)])).toEqual([
      ['/api/player/confirm', { position: 1 }],
      ['/api/player/select', { position: 0 }],
      ['/api/player/select', { position: 2 }],
    ]);
  });
});
