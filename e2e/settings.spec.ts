import type { Locator, Page } from '@playwright/test';

import { expect, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

const TV_SIZES = [
  { width: 1440, height: 810 },
  { width: 1280, height: 720 },
];
const SCREEN_MARGIN = 48;

const expectOnlyMiddleScrolls = async (page: Page, dialog: Locator, closeText: string): Promise<void> => {
  const title = dialog.getByRole('heading', { name: 'Ustawienia', exact: true });
  const close = dialog.getByTestId('settings-close');
  const middle = dialog.getByTestId('modal-body');
  const lastField = dialog.getByTestId('time-autoAdvance');
  await expect(close).toHaveText(closeText);
  const screenHeight = await page.evaluate(() => window.innerHeight);
  const { height } = (await dialog.boundingBox())!;
  expect(height).toBeLessThanOrEqual(screenHeight - SCREEN_MARGIN);
  expect(await middle.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await middle.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
  expect(await dialog.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(false);

  const ends = async () => [await title.boundingBox(), await close.boundingBox()];
  const before = await ends();

  for (const scrollTop of [0, height]) {
    await middle.evaluate((el, top) => el.scrollTo(0, top), scrollTop);
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect(close).toBeInViewport({ ratio: 1 });
    expect(await ends()).toEqual(before);
  }

  await middle.evaluate((el) => el.scrollTo(0, 0));
  await dialog.getByTestId('time-thiefSelection').focus();
  await page.keyboard.press('Tab');
  await expect(lastField).toBeFocused();
  await expect(lastField).toBeInViewport({ ratio: 1 });
};

const expectProblemInView = async (page: Page, dialog: Locator): Promise<void> => {
  await page.route('**/game/settings', (route) => route.fulfill({ status: 409, json: { error: 'already-started' } }));
  await dialog.getByTestId('modal-body').evaluate((el) => el.scrollTo(0, 0));
  await dialog.getByRole('radio', { name: 'Na głos' }).click();
  await expect(dialog.getByTestId('game-settings-problem')).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByTestId('settings-close')).toBeInViewport({ ratio: 1 });
  await page.unroute('**/game/settings');
};

test(
  'the host sets the times, the song start, the answer mode and the target in the lobby settings, they stay after a reload, and "Gracze" opens the players window',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await expect(tv.getByTestId('target-summary')).toHaveText('Gramy do 10 kart');
    await tv.getByTestId('settings-open').click();
    const dialog = tv.getByTestId('lobby-settings');
    await expect(dialog.getByTestId('time-selection')).toHaveValue('60');
    await expect(dialog.getByTestId('time-autoAdvance')).toHaveValue('20');
    await expect(dialog.getByRole('radio', { name: 'Wpisywany' })).toBeChecked();
    await expect(dialog.getByTestId('song-start-value')).toHaveText('30 s');

    const timeSaved = tv.waitForResponse((res) => res.url().endsWith('/api/host/game/settings'));
    await dialog.getByTestId('time-selection').fill('90');
    expect((await timeSaved).status()).toBe(204);
    await expect(dialog.getByTestId('time-answerVoice')).toHaveValue('10');
    await expect(dialog.getByTestId('time-answerType')).toHaveValue('20');
    await dialog.getByTestId('time-answerType').fill('2');
    await dialog.getByTestId('time-answerType').blur();
    await expect(dialog.getByTestId('time-answerType')).toHaveValue('20');
    await dialog.getByRole('radio', { name: 'Na głos' }).click();
    await expect(dialog.getByRole('radio', { name: 'Na głos' })).toBeChecked();
    const songStartSaved = tv.waitForResponse((res) => res.url().endsWith('/api/host/game/settings'));
    await dialog.getByTestId('song-start').fill('0');
    expect((await songStartSaved).status()).toBe(204);
    const targetSaved = tv.waitForResponse((res) => res.url().endsWith('/api/host/game/target'));
    await dialog.getByTestId('target').fill('7');
    await targetSaved;
    await expect(dialog.getByTestId('years')).toBeVisible();
    await dialog.getByTestId('settings-close').click();
    await expect(tv.getByTestId('target-summary')).toHaveText('Gramy do 7 kart');

    await tv.reload();
    await tv.getByTestId('settings-open').click();
    await expect(dialog.getByTestId('time-selection')).toHaveValue('90');
    await expect(dialog.getByTestId('time-answerVoice')).toHaveValue('10');
    await expect(dialog.getByTestId('time-answerType')).toHaveValue('20');
    await expect(dialog.getByRole('radio', { name: 'Na głos' })).toBeChecked();
    await expect(dialog.getByTestId('target-value')).toHaveText('7 kart');
    await expect(dialog.getByTestId('song-start-value')).toHaveText('0 s');

    await party.joinByApi('Kasia');
    await party.joinByApi('Ola');
    await expect(dialog.getByTestId('settings-players')).toHaveText('Gracze2 przy stole');
    await dialog.getByTestId('settings-players').click();
    await expect(tv.getByTestId('players-dialog').getByTestId('dialog-player')).toHaveCount(2);
    await tv.getByTestId('players-close').click();
    await expect(tv.getByTestId('players-dialog')).toBeHidden();
    await expect(dialog).toBeVisible();
  },
);

test(
  'the title, "Gotowe" and an error of the lobby settings are in view without a scroll',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await tv.getByTestId('spotify-connect').click();
    await expect(tv.getByTestId('spotify-state')).toHaveText('Spotify');
    const dialog = tv.getByTestId('lobby-settings');

    for (const size of TV_SIZES) {
      await tv.setViewportSize(size);
      await tv.getByTestId('settings-open').click();
      await expect(dialog.getByTestId('years')).toBeVisible();
      await expectOnlyMiddleScrolls(tv, dialog, 'Gotowe');
      await expectProblemInView(tv, dialog);
      await dialog.getByTestId('settings-close').click();
      await expect(dialog).toBeHidden();
    }
  },
);

test(
  'the title, "Zamknij" and an error of the game settings are in view without a scroll, on the TV and for the Phone host',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    await startGame(tv);
    const { otherName, other: phoneHost } = await activePhones(tv, phones);
    const dialog = tv.getByTestId('game-settings');

    for (const size of TV_SIZES) {
      await tv.setViewportSize(size);
      await tv.getByTestId('game-settings-open').click();
      await expectOnlyMiddleScrolls(tv, dialog, 'Zamknij');
      await expectProblemInView(tv, dialog);
      await dialog.getByTestId('phone-host').selectOption({ label: otherName });
      await dialog.getByTestId('settings-close').click();
      await expect(dialog).toBeHidden();
    }

    await phoneHost.getByTestId('host-sheet-open').click();
    await phoneHost.getByTestId('host-sheet-settings').click();
    const phoneDialog = phoneHost.getByTestId('game-settings');

    for (const size of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      await phoneHost.setViewportSize(size);
      await expectOnlyMiddleScrolls(phoneHost, phoneDialog, 'Zamknij');
      await expectProblemInView(phoneHost, phoneDialog);
    }
  },
);
