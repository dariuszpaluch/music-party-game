/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { mount, typeInto } from '../testing/mount';
import { RangeControl } from './RangeControl';

const WAIT_MS = 300;

const mountVolume = () => {
  const onChange = jest.fn();
  const volume = (saved: number) => (
    <RangeControl id="volume" label="Volume" min={0} max={100} saved={saved} onChange={onChange} />
  );
  const { byTestId, rerender } = mount(volume(50));
  const slider = () => byTestId<HTMLInputElement>('volume')!;
  const point = (type: string) => act(() => void slider().dispatchEvent(new Event(type, { bubbles: true })));

  return {
    onChange,
    shown: () => Number(slider().value),
    save: (saved: number) => rerender(volume(saved)),
    move: (value: number) => typeInto(slider(), String(value)),
    press: () => point('pointerdown'),
    release: () => point('pointerup'),
    wait: () => act(() => void jest.advanceTimersByTime(WAIT_MS)),
  };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('RangeControl with a change from another screen', () => {
  it('shows the change when nobody moves the slider', () => {
    const { save, shown } = mountVolume();

    save(80);

    expect(shown()).toBe(80);
  });

  it('keeps the value of a move that is not sent yet, and sends it', () => {
    const { move, save, shown, wait, onChange } = mountVolume();
    move(60);

    save(80);
    expect(shown()).toBe(60);
    wait();

    expect({ shown: shown(), sent: onChange.mock.calls }).toEqual({
      shown: 60,
      sent: [[60]],
    });
  });

  it('keeps the value while the host holds the slider still, and shows the change on release', () => {
    const { press, move, wait, save, release, shown, onChange } = mountVolume();
    press();
    move(60);
    wait();
    save(60);

    save(80);
    expect(shown()).toBe(60);
    release();

    expect({ shown: shown(), sent: onChange.mock.calls }).toEqual({
      shown: 80,
      sent: [[60]],
    });
  });

  it('keeps the last move on release when the change came before it', () => {
    const { press, save, move, release, shown, wait, onChange } = mountVolume();
    press();
    save(80);
    move(60);
    wait();

    release();

    expect({ shown: shown(), sent: onChange.mock.calls }).toEqual({
      shown: 60,
      sent: [[60]],
    });
  });

  it('keeps the value of a keyboard move when the host later clicks anywhere', () => {
    const { move, save, wait, release, shown } = mountVolume();
    move(60);
    save(80);
    wait();
    save(60);

    release();

    expect(shown()).toBe(60);
  });

  it('keeps the last move on release when an earlier value of the same drag is saved before it is sent', () => {
    const { press, move, save, wait, release, shown } = mountVolume();
    press();
    move(60);
    wait();
    move(70);
    save(60);
    wait();

    release();

    expect(shown()).toBe(70);
  });

  it('follows the changes again after the release', () => {
    const { press, move, release, save, shown } = mountVolume();
    press();
    move(60);
    release();

    save(60);
    save(80);

    expect(shown()).toBe(80);
  });
});
