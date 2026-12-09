import type { Page } from '@playwright/test';

import { expect, test } from './support';

/**
 * Opens the host screen and runs the (fake) Spotify login.
 * @param host - Host page.
 */
const connectSpotify = async (host: Page): Promise<void> => {
  await host.getByTestId('spotify-connect').click();
  await expect(host.getByTestId('spotify-state')).toHaveText('Spotify połączone');
};

test('the host connects Spotify, picks a speaker and the choice survives a reload', async ({ party }) => {
  const host = await party.openHost();
  await expect(host.getByTestId('spotify-state')).toHaveText('Spotify niepołączone');
  await expect(host.getByTestId('music-problem')).toContainText('Spotify nie jest połączone');
  await expect(host.getByTestId('speaker')).toHaveCount(0);

  await connectSpotify(host);
  await expect(host.getByTestId('music-problem')).toHaveCount(0);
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
  // The slider waits a moment after the last move before it tells the server
  const changed = saved('volume');
  await host.getByTestId('volume').fill('70');
  await expect(host.getByTestId('volume-value')).toHaveText('70%');
  await changed;

  await host.reload();
  await expect(host.getByTestId('speaker')).toHaveValue('sonos-kuchnia');
  await expect(host.getByTestId('volume-value')).toHaveText('70%');
});

test('Test plays on the picked speaker without a message', async ({ party }) => {
  const host = await party.openHost();
  await connectSpotify(host);
  await host.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });

  const answered = host.waitForResponse((res) => res.url().endsWith('/api/host/music/test'));
  await host.getByTestId('speaker-test').click();

  expect((await answered).status()).toBe(204);
  await expect(host.getByTestId('music-problem')).toHaveCount(0);
});

test('the host sees a clear message when the speaker cannot be used', async ({ party }) => {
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
  await expect(host.getByTestId('volume')).toBeDisabled();
});

test('a slider move is saved on release, before the pause timer', { tag: '@flow' }, async ({ party }) => {
  const host = await party.openHost();
  await connectSpotify(host);
  await host.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await host.getByTestId('volume').focus();

  const sent = host.waitForRequest((req) => req.url().endsWith('/api/host/music/volume'), { timeout: 200 });
  await host.keyboard.press('ArrowRight');

  expect((await sent).postDataJSON()).toEqual({ percent: 51 });
});

test('the host sees why a Spotify login did not finish, once', async ({ party }) => {
  const host = await party.openHost();
  await host.goto('/host?spotify=failed');
  await expect(host.getByTestId('login-problem')).toContainText('Nie udało się zalogować');
  expect(host.url()).not.toContain('spotify=');

  await host.reload();
  await expect(host.getByTestId('login-problem')).toHaveCount(0);
});

test('a phone never gets the Spotify host API', async ({ page, party }) => {
  await party.openHost();
  await page.goto('/');
  expect((await page.request.get('/api/host/music')).status()).toBe(403);
  expect((await page.request.post('/api/host/music/test')).status()).toBe(403);
});
