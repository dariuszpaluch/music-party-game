import type { Page } from '@playwright/test';

import { expect, test } from './support';

/**
 * Opens the host screen and runs the (fake) Spotify login.
 * @param host - Host page.
 */
const connectSpotify = async (host: Page): Promise<void> => {
  await host.getByTestId('spotify-connect').click();
  await expect(host.getByTestId('spotify-state')).toHaveText('Spotify');
};

/**
 * Opens the settings window of the lobby, where the volumes are, and returns it.
 * @param host - Host page.
 */
const openSettings = async (host: Page) => {
  await host.getByTestId('settings-open').click();
  return host.getByTestId('lobby-settings');
};

test(
  'the host connects Spotify, picks a speaker and the choice survives a reload',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    // The red alert has the way to connect; Start says what is missing
    await expect(host.getByTestId('spotify-alert')).toContainText('Spotify nie jest połączone');
    await expect(host.getByTestId('spotify-state')).toHaveCount(0);
    await expect(host.getByTestId('speaker')).toHaveCount(0);
    await expect(host.getByTestId('start-game')).toBeDisabled();
    await expect(host.getByTestId('start-missing')).toContainText('połączenia ze Spotify');

    await connectSpotify(host);
    await expect(host.getByTestId('spotify-alert')).toHaveCount(0);
    await expect(host.getByTestId('speaker').locator('option')).toHaveText([
      'Wybierz głośnik',
      'Sonos Salon',
      'Sonos Kuchnia',
      'Sonos Łazienka',
      'Sonos Garaż (bez sterowania)',
      'Echo Taras (bez głośności)',
    ]);
    const saved = (what: string) => host.waitForResponse((res) => res.url().endsWith(`/api/host/music/${what}`));
    const picked = saved('speaker');
    await host.getByTestId('speaker').selectOption({ label: 'Sonos Kuchnia' });
    await picked;
    // The volumes are in the settings window; the slider waits a moment after the last move before it tells the server
    const dialog = await openSettings(host);
    const changed = saved('volume');
    await dialog.getByTestId('volume').fill('70');
    await expect(dialog.getByTestId('volume-value')).toHaveText('70%');
    await changed;

    await host.reload();
    await expect(host.getByTestId('speaker')).toHaveValue('sonos-kuchnia');
    await expect(host.getByTestId('start-missing')).not.toContainText('głośnika');
    await expect(await openSettings(host).then((d) => d.getByTestId('volume-value'))).toHaveText('70%');
  },
);

test('the host sees a clear message when the speaker cannot be used', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await connectSpotify(host);
  const problem = host.getByTestId('music-problem');
  await host.getByTestId('speaker-test').click();
  await expect(problem).toHaveText('Najpierw wybierz głośnik.');

  await host.getByTestId('speaker').selectOption({ label: 'Sonos Łazienka' });
  await host.getByTestId('speaker-test').click();
  await expect(problem).toContainText('Nie widzę tego głośnika');

  await host.getByTestId('speaker').selectOption({ label: 'Sonos Garaż (bez sterowania)' });
  await host.getByTestId('speaker-test').click();
  await expect(problem).toContainText('nie pozwala sterować');

  // A speaker without volume control: the slider is off, so the host cannot ask for the impossible
  await host.getByTestId('speaker').selectOption({ label: 'Echo Taras (bez głośności)' });
  await expect((await openSettings(host)).getByTestId('volume')).toBeDisabled();
});

test('a slider move is saved on release, before the pause timer', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await connectSpotify(host);
  await host.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await (await openSettings(host)).getByTestId('volume').focus();

  const sent = host.waitForRequest((req) => req.url().endsWith('/api/host/music/volume'), { timeout: 200 });
  await host.keyboard.press('ArrowRight');

  expect((await sent).postDataJSON()).toEqual({ percent: 51 });
});

test('the host sees why a Spotify login did not finish, once', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await host.goto('/admin?spotify=failed');
  await expect(host.getByTestId('login-problem')).toContainText('Nie udało się zalogować');
  expect(host.url()).not.toContain('spotify=');

  await host.reload();
  await expect(host.getByTestId('login-problem')).toHaveCount(0);
});
