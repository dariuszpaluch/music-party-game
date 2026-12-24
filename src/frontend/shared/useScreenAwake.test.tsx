/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { installWakeLock, removeWakeLock } from '../testing/fakeWakeLock';
import { mount, type Mounted } from '../testing/mount';
import { useScreenAwake } from './useScreenAwake';

const Probe = ({ isAwake }: { isAwake: boolean }) => {
  useScreenAwake(isAwake);

  return null;
};

const show = async (isAwake: boolean): Promise<Mounted> => {
  const probe = mount(<Probe isAwake={isAwake} />);
  await act(async () => undefined);

  return probe;
};

const stop = (probe: Mounted): Promise<void> => act(async () => probe.rerender(<Probe isAwake={false} />));

const showPage = (state: DocumentVisibilityState): Promise<void> =>
  act(async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  });

const unhandled = jest.fn();

beforeEach(async () => {
  await showPage('visible');
  process.on('unhandledRejection', unhandled);
});

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  process.off('unhandledRejection', unhandled);
  removeWakeLock();
  expect(unhandled).not.toHaveBeenCalled();
});

describe('useScreenAwake', () => {
  it('asks for one screen lock and holds it', async () => {
    const wakeLock = installWakeLock();
    const probe = await show(true);
    await act(async () => probe.rerender(<Probe isAwake />));

    expect(wakeLock.requests.map(({ type }) => type)).toEqual(['screen']);
    expect(wakeLock.held()).toBe(1);
  });

  it('asks for nothing while the screen may sleep, also when the page comes back', async () => {
    const wakeLock = installWakeLock();
    await show(false);
    await showPage('hidden');
    await showPage('visible');

    expect(wakeLock.requests).toEqual([]);
  });

  it('asks again when the page comes back, and not while it is hidden', async () => {
    const wakeLock = installWakeLock();
    await show(true);

    await showPage('hidden');
    expect(wakeLock.requests).toHaveLength(1);
    expect(wakeLock.held()).toBe(0);

    await showPage('visible');
    expect(wakeLock.requests).toHaveLength(2);
    expect(wakeLock.held()).toBe(1);
  });

  it('lets the screen sleep when it stops, and does not ask again after that', async () => {
    const wakeLock = installWakeLock();
    const probe = await show(true);
    await stop(probe);
    await showPage('hidden');
    await showPage('visible');

    expect(wakeLock.held()).toBe(0);
    expect(wakeLock.requests).toHaveLength(1);
  });

  it('lets the screen sleep when the component goes away', async () => {
    const wakeLock = installWakeLock();
    const probe = await show(true);
    await act(async () => probe.unmount());

    expect(wakeLock.held()).toBe(0);
  });

  it('gives back a lock that comes after the stop', async () => {
    const wakeLock = installWakeLock({ answers: 'on-demand' });
    const probe = await show(true);
    await stop(probe);
    await wakeLock.requests[0].answer();

    expect(wakeLock.held()).toBe(0);
  });

  it('holds one lock when the page hides and comes back before the first answer', async () => {
    const wakeLock = installWakeLock({ answers: 'on-demand' });
    await show(true);
    await showPage('hidden');
    await showPage('visible');
    await wakeLock.requests[0].answer();
    await wakeLock.requests[1].answer();

    expect(wakeLock.held()).toBe(1);
  });

  it('does not ask again when the browser drops the lock of a visible page, only when the page comes back', async () => {
    const wakeLock = installWakeLock();
    await show(true);
    await act(async () => wakeLock.dropAll());
    expect(wakeLock.requests).toHaveLength(1);

    await showPage('hidden');
    await showPage('visible');
    expect(wakeLock.held()).toBe(1);
  });

  it('stays quiet after a refusal, and asks again when the page comes back', async () => {
    const wakeLock = installWakeLock({ answers: 'on-demand' });
    await show(true);
    await wakeLock.requests[0].refuse();
    expect(wakeLock.requests).toHaveLength(1);

    await showPage('hidden');
    await showPage('visible');
    await wakeLock.requests[1].answer();
    expect(wakeLock.held()).toBe(1);
  });

  it('does nothing without the API', async () => {
    removeWakeLock();
    const probe = await show(true);
    await showPage('hidden');
    await showPage('visible');

    await expect(stop(probe)).resolves.toBeUndefined();
  });
});
