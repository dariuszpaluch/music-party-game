/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { GameProblem } from './i18n';
import { useAction } from './useAction';

type Action = ReturnType<typeof useAction>;

const answerLater = () => {
  let answer: (problem: GameProblem | null) => void = () => undefined;
  const send = jest.fn(
    () =>
      new Promise<GameProblem | null>((resolve) => {
        answer = resolve;
      }),
  );

  return { send, answer: (problem: GameProblem | null) => answer(problem) };
};

const mount = (): (() => Action) => {
  let action: Action | undefined;

  const Probe = () => {
    action = useAction();

    return null;
  };

  act(() => createRoot(document.createElement('div')).render(<Probe />));

  return () => action as Action;
};

beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));

describe('useAction', () => {
  it('sends nothing on a second tap while the first request is in flight', async () => {
    const action = mount();
    const { send, answer } = answerLater();

    act(() => void action().run(send));
    expect(action().sending).toBe(true);
    expect(action().run(send)).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);

    await act(async () => answer(null));
    expect(action().sending).toBe(false);
    act(() => void action().run(send));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('shows the refusal and lets the player try again', async () => {
    const action = mount();
    const { send, answer } = answerLater();

    act(() => void action().run(send));
    await act(async () => answer('time-over'));

    expect({ sending: action().sending, problem: action().problem }).toEqual({ sending: false, problem: 'time-over' });
  });

  it('clears the last refusal when a new request succeeds', async () => {
    const action = mount();
    await act(async () => void (await action().run(async () => 'failed')));
    expect(action().problem).toBe('failed');

    let result: GameProblem | null | undefined;
    await act(async () => {
      result = await action().run(async () => null);
    });

    expect({ result, sending: action().sending, problem: action().problem }).toEqual({
      result: null,
      sending: false,
      problem: null,
    });
  });
});
