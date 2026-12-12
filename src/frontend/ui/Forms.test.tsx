/**
 * @jest-environment jsdom
 */
import { act, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { Input } from './Input';
import { Select } from './Select';
import { Slider } from './Slider';
import { Switch } from './Switch';

let container: HTMLDivElement;
let root: Root;

/**
 * Renders a node into the fresh container.
 * @param node - What to render.
 */
const render = (node: ReactNode): void => act(() => root.render(node));

/**
 * Finds an element by its id.
 * @param id - The element id.
 * @returns the element.
 */
const byId = (id: string): HTMLElement => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`no element ${id}`);
  return element;
};

/**
 * The accessible name of a form control: its `aria-label` or the text of the `<label for>` that points at it.
 * @param control - The input or select.
 * @returns the name.
 */
const nameOf = (control: HTMLElement): string =>
  control.getAttribute('aria-label') ?? container.querySelector(`label[for="${control.id}"]`)?.textContent ?? '';

/**
 * The text of the elements an `aria-describedby` points at.
 * @param control - The control.
 * @returns the joined text.
 */
const descriptionOf = (control: HTMLElement): string =>
  (control.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => byId(id).textContent)
    .join(' ');

describe('form controls', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  describe('Switch', () => {
    it('passes native props through', () => {
      render(<Switch checked={false} onChange={() => undefined} aria-label="Wyłącz" data-testid="sw" title="tip" />);
      const button = container.querySelector('button')!;
      expect(button.dataset.testid).toBe('sw');
      expect(button.title).toBe('tip');
    });

    it('keeps the same role and name when it is toggled, and hides the Tak / Nie text', () => {
      const Screen = (): ReactNode => {
        const [on, setOn] = useState(false);
        return <Switch checked={on} onChange={setOn} onLabel="Tak" offLabel="Nie" aria-label="Wonderwall" />;
      };
      render(<Screen />);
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
      render(<Input label="Nazwa" hint="Do 10 znaków" />);
      const input = container.querySelector('input')!;
      expect(nameOf(input)).toBe('Nazwa');
      expect(descriptionOf(input)).toBe('Do 10 znaków');
      render(<Input label="Nazwa" hint="Do 10 znaków" error="Za krótka" />);
      expect(nameOf(container.querySelector('input')!)).toBe('Nazwa');
      expect(descriptionOf(container.querySelector('input')!)).toBe('Za krótka');
      expect(container.querySelector('label')!.textContent).toBe('Nazwa');
    });

    it('announces an error line as an alert, a hint is not one', () => {
      render(<Input label="Nazwa" hint="Do 10 znaków" />);
      expect(container.querySelector('[role="alert"]')).toBeNull();
      render(<Input label="Nazwa" error="Za krótka" />);
      expect(container.querySelector('[role="alert"]')?.textContent).toBe('Za krótka');
    });

    it('uses a passed id for the label link and merges aria-describedby', () => {
      render(<Input id="mine" label="Nazwa" hint="Podpowiedź" aria-describedby="extra" />);
      const input = byId('mine');
      expect(container.querySelector('label')!.htmlFor).toBe('mine');
      expect(input.getAttribute('aria-describedby')!.split(' ')).toEqual(['extra', expect.stringContaining('mine')]);
      expect(input.getAttribute('aria-describedby')).toContain('extra');
    });

    it('counts the typing of an uncontrolled field and calls the passed onChange', () => {
      const onChange = jest.fn();
      render(<Input aria-label="Nazwa" maxLength={10} defaultValue="abc" counter onChange={onChange} />);
      const counter = (): string => container.querySelector('[aria-hidden="true"]')!.textContent ?? '';
      expect(counter()).toBe('3 / 10');
      const input = container.querySelector('input')!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'abcde');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(counter()).toBe('5 / 10');
      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });

  describe('Select', () => {
    it('is named by the label with a label-for link', () => {
      render(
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
    it.each([
      [5, 15, 1, '10'],
      [20, 100, 10, '60'],
      [5, 20, 5, '15'],
    ])('puts the middle tick of %i to %i with step %i on the step grid (%s)', (min, max, step, middle) => {
      render(<Slider label="Cel" value={min} min={min} max={max} step={step} ticks onChange={() => undefined} />);
      const ticks = [...container.querySelectorAll('[aria-hidden="true"] > span')].map((span) => span.textContent);
      expect(ticks).toEqual([String(min), middle, String(max)]);
    });
  });
});
