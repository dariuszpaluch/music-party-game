import type { Page } from '@playwright/test';

import { expect, test } from './support';

const connectSpotify = async (tv: Page): Promise<void> => {
  await tv.getByTestId('spotify-connect').click();
  await expect(tv.getByTestId('spotify-state')).toHaveText('Spotify');
};

const openSettings = async (tv: Page) => {
  await tv.getByTestId('settings-open').click();

  return tv.getByTestId('lobby-settings');
};

test(
  'the host connects Spotify, picks a speaker and the choice survives a reload',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await expect(tv.getByTestId('spotify-alert')).toContainText('Spotify nie jest połączone');
    await expect(tv.getByTestId('spotify-state')).toHaveCount(0);
    await expect(tv.getByTestId('speaker')).toHaveCount(0);
    await expect(tv.getByTestId('start-game')).toBeDisabled();
    await expect(tv.getByTestId('start-missing')).toContainText('połączenia ze Spotify');

    await connectSpotify(tv);
    await expect(tv.getByTestId('spotify-alert')).toHaveCount(0);
    await expect(tv.getByTestId('speaker').locator('option')).toHaveText([
      'Wybierz głośnik',
      'Sonos Salon',
      'Sonos Kuchnia',
      'Sonos Łazienka',
      'Sonos Garaż (bez sterowania)',
      'Echo Taras (bez głośności)',
    ]);
    const saved = (what: string) => tv.waitForResponse((res) => res.url().endsWith(`/api/host/music/${what}`));
    const picked = saved('speaker');
    await tv.getByTestId('speaker').selectOption({ label: 'Sonos Kuchnia' });
    await picked;
    const dialog = await openSettings(tv);
    const changed = saved('reveal-volume');
    await dialog.getByTestId('reveal-volume').fill('70');
    await expect(dialog.getByTestId('reveal-volume-value')).toHaveText('70%');
    await changed;

    await tv.reload();
    await expect(tv.getByTestId('speaker')).toHaveValue('sonos-kuchnia');
    await expect(tv.getByTestId('start-missing')).not.toContainText('głośnika');
    await expect(await openSettings(tv).then((d) => d.getByTestId('reveal-volume-value'))).toHaveText('70%');
  },
);

test('the host sees a clear message when the speaker cannot be used', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await connectSpotify(tv);
  const problem = tv.getByTestId('music-problem');
  await tv.getByTestId('speaker-test').click();
  await expect(problem).toHaveText('Najpierw wybierz głośnik.');

  await tv.getByTestId('speaker').selectOption({ label: 'Sonos Łazienka' });
  await tv.getByTestId('speaker-test').click();
  await expect(problem).toContainText('Nie widzę tego głośnika');

  await tv.getByTestId('speaker').selectOption({ label: 'Sonos Garaż (bez sterowania)' });
  await tv.getByTestId('speaker-test').click();
  await expect(problem).toContainText('nie pozwala sterować');

  await tv.getByTestId('speaker').selectOption({ label: 'Echo Taras (bez głośności)' });
  await expect((await openSettings(tv)).getByTestId('reveal-volume')).toBeDisabled();
});

test('a slider move is saved on release, before the pause timer', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await connectSpotify(tv);
  await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await (await openSettings(tv)).getByTestId('reveal-volume').focus();

  const sent = tv.waitForRequest((req) => req.url().endsWith('/api/host/music/reveal-volume'), { timeout: 200 });
  await tv.keyboard.press('ArrowRight');

  expect((await sent).postDataJSON()).toEqual({ percent: 51 });
});

test('the host sees why a Spotify login did not finish, once', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await tv.goto('/admin?spotify=failed');
  await expect(tv.getByTestId('login-problem')).toContainText('Nie udało się zalogować');
  expect(tv.url()).not.toContain('spotify=');

  await tv.reload();
  await expect(tv.getByTestId('login-problem')).toHaveCount(0);
});
