/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { mount } from '../testing/mount';
import type { GameProblem } from './i18n';
import { useAction, type ActionResult } from './useAction';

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

const mountAction = (): (() => Action) => {
  let action: Action | undefined;

  const Probe = () => {
    action = useAction();

    return null;
  };

  mount(<Probe />);

  return () => action as Action;
};

describe('useAction', () => {
  it('gives `busy` and sends nothing on a second tap while the first request is in flight', async () => {
    const action = mountAction();
    const { send, answer } = answerLater();

    act(() => void action().run(send));
    expect(action().sending).toBe(true);
    await expect(action().run(send)).resolves.toBe('busy');
    expect(send).toHaveBeenCalledTimes(1);

    await act(async () => answer(null));
    expect(action().sending).toBe(false);
    act(() => void action().run(send));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('shows the refusal and lets the player try again', async () => {
    const action = mountAction();
    const { send, answer } = answerLater();

    let result: Promise<ActionResult> | undefined;
    act(() => {
      result = action().run(send);
    });
    await act(async () => answer('time-over'));

    await expect(result).resolves.toBe('refused');
    expect({ sending: action().sending, problem: action().problem }).toEqual({ sending: false, problem: 'time-over' });
  });

  it('clears the last refusal when a new request succeeds', async () => {
    const action = mountAction();
    await act(async () => void (await action().run(async () => 'failed')));
    expect(action().problem).toBe('failed');

    let result: ActionResult | undefined;
    await act(async () => {
      result = await action().run(async () => null);
    });

    expect({ result, sending: action().sending, problem: action().problem }).toEqual({
      result: 'accepted',
      sending: false,
      problem: null,
    });
  });

  it.each<[string, GameProblem | null, GameProblem | null]>([
    ['refused', 'failed', null],
    ['accepted', null, 'failed'],
  ])('keeps the problem of the newest run when an older one is %s later', async (_name, ofOlder, ofNewest) => {
    const action = mountAction();
    const older = answerLater();
    const newest = answerLater();

    let results: Promise<ActionResult[]> | undefined;
    act(() => {
      results = Promise.all([action().runAlways(older.send), action().runAlways(newest.send)]);
    });
    await act(async () => newest.answer(ofNewest));
    await act(async () => older.answer(ofOlder));

    expect(action().problem).toBe(ofNewest);
    await expect(results).resolves.toEqual([ofOlder, ofNewest].map((problem) => (problem ? 'refused' : 'accepted')));
  });
});
