/**
 * @jest-environment jsdom
 */
import { act, useState, type ReactNode } from 'react';

import { mount, typeInto } from '../testing/mount';
import { Input } from './Input';
import { Select } from './Select';
import { Slider } from './Slider';
import { Switch } from './Switch';

const byId = (id: string): HTMLElement => {
  const element = document.getElementById(id);

  if (!element) {
    throw new Error(`no element ${id}`);
  }

  return element;
};

const nameOf = (control: HTMLElement): string =>
  control.getAttribute('aria-label') ?? document.querySelector(`label[for="${control.id}"]`)?.textContent ?? '';

const descriptionOf = (control: HTMLElement): string =>
  (control.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => byId(id).textContent)
    .join(' ');

describe('form controls', () => {
  describe('Switch', () => {
    it('passes native props through', () => {
      const { container } = mount(
        <Switch checked={false} onChange={() => undefined} aria-label="Wyłącz" data-testid="sw" title="tip" />,
      );
      const button = container.querySelector('button')!;
      expect(button.dataset.testid).toBe('sw');
      expect(button.title).toBe('tip');
    });

    it('keeps the same role and name when it is toggled, and hides the Tak / Nie text', () => {
      const Screen = (): ReactNode => {
        const [on, setOn] = useState(false);

        return <Switch checked={on} onChange={setOn} onLabel="Tak" offLabel="Nie" aria-label="Wonderwall" />;
      };

      const { container } = mount(<Screen />);
      const button = container.querySelector('button')!;
      const before = [button.getAttribute('role'), button.getAttribute('aria-label')];
      expect(button.querySelector('[aria-hidden="true"]')!.textContent).toBe('Nie');
      act(() => button.click());
      expect([button.getAttribute('role'), button.getAttribute('aria-label')]).toEqual(before);
      expect(button.getAttribute('aria-checked')).toBe('true');
      expect(button.querySelector('[aria-hidden="true"]')!.textContent).toBe('Tak');
    });
  });

  describe('Input', () => {
    it('is named by the label only, with the hint and the error as its description', () => {
      const { container, rerender } = mount(<Input label="Nazwa" hint="Do 10 znaków" />);
      const input = container.querySelector('input')!;
      expect(nameOf(input)).toBe('Nazwa');
      expect(descriptionOf(input)).toBe('Do 10 znaków');
      rerender(<Input label="Nazwa" hint="Do 10 znaków" error="Za krótka" />);
      expect(nameOf(container.querySelector('input')!)).toBe('Nazwa');
      expect(descriptionOf(container.querySelector('input')!)).toBe('Za krótka');
      expect(container.querySelector('label')!.textContent).toBe('Nazwa');
    });

    it('announces an error line as an alert, a hint is not one', () => {
      const { container, rerender } = mount(<Input label="Nazwa" hint="Do 10 znaków" />);
      expect(container.querySelector('[role="alert"]')).toBeNull();
      rerender(<Input label="Nazwa" error="Za krótka" />);
      expect(container.querySelector('[role="alert"]')?.textContent).toBe('Za krótka');
    });

    it('uses a passed id for the label link and merges aria-describedby', () => {
      const { container } = mount(<Input id="mine" label="Nazwa" hint="Podpowiedź" aria-describedby="extra" />);
      const input = byId('mine');
      expect(container.querySelector('label')!.htmlFor).toBe('mine');
      expect(input.getAttribute('aria-describedby')!.split(' ')).toEqual(['extra', expect.stringContaining('mine')]);
      expect(input.getAttribute('aria-describedby')).toContain('extra');
    });

    it('counts the typing of an uncontrolled field and calls the passed onChange', () => {
      const onChange = jest.fn();
      const { container } = mount(
        <Input aria-label="Nazwa" maxLength={10} defaultValue="abc" counter onChange={onChange} />,
      );
      const counter = (): string => container.querySelector('[aria-hidden="true"]')!.textContent ?? '';
      expect(counter()).toBe('3 / 10');
      const input = container.querySelector('input')!;
      typeInto(input, 'abcde');
      expect(counter()).toBe('5 / 10');
      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });

  describe('Select', () => {
    it('is named by the label with a label-for link', () => {
      const { container } = mount(
        <Select label="Głośnik">
          <option>A</option>
        </Select>,
      );
      const select = container.querySelector('select')!;
      expect(nameOf(select)).toBe('Głośnik');
      expect(container.querySelector('label')!.textContent).toBe('Głośnik');
    });
  });

  describe('Slider', () => {
    it('puts a mark at each round number, at its share of the way of the thumb', () => {
      const { container } = mount(
        <Slider label="Cel" value={10} min={5} max={20} tickStep={5} onChange={() => undefined} />,
      );
      const marks = [...container.querySelectorAll<HTMLElement>('[aria-hidden="true"] > span')].map((mark) => ({
        text: mark.textContent,
        share: Number(mark.style.getPropertyValue('--share')),
      }));
      expect(marks).toEqual([
        { text: '5', share: 0 },
        { text: '10', share: expect.closeTo(0.333) },
        { text: '15', share: expect.closeTo(0.667) },
        { text: '20', share: 1 },
      ]);
    });

    it('has no marks without a tick step', () => {
      const { container } = mount(<Slider label="Cel" value={10} min={5} max={20} onChange={() => undefined} />);
      expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
    });
  });
});
