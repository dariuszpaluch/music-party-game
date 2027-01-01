import type { Locator, Page } from '@playwright/test';

import { expect, startGame, test } from './support';
import { setUpTable } from './table';

const openGameSettings = async (tv: Page): Promise<Locator> => {
  await tv.getByTestId('game-settings-open').click();

  return tv.getByTestId('game-settings');
};

const openLobbySettings = async (tv: Page): Promise<Locator> => {
  await tv.getByTestId('settings-open').click();

  return tv.getByTestId('lobby-settings');
};

const changeOnFirstShowsOnSecond = async (first: Locator, second: Locator): Promise<void> => {
  for (const [slider, value] of [
    ['reveal-volume', '70'],
    ['quiet-volume', '15'],
  ]) {
    await first.getByTestId(slider).fill(value);
    await expect(second.getByTestId(slider)).toHaveValue(value);
    await expect(second.getByTestId(`${slider}-value`)).toHaveText(`${value}%`);
  }
};

test(
  'a change in the Lobby on one TV shows on the other TV, also after a lost connection',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const first = await party.openTv();
    await first.getByTestId('spotify-connect').click();
    await expect(first.getByTestId('spotify-state')).toHaveText('Spotify');
    const second = await party.openTv();
    await expect(second.getByTestId('collections-summary')).toHaveText('1 kolekcja · 3 piosenki');

    await first.getByTestId('collection-fx-mixed').click();
    await expect(second.getByTestId('collections-summary')).toHaveText('2 kolekcje · 4 piosenki');
    await expect(second.getByTestId('collection-fx-mixed')).toHaveAttribute('aria-pressed', 'true');

    await first.getByTestId('speaker').selectOption({ label: 'Sonos Kuchnia' });
    await expect(second.getByTestId('speaker')).toHaveValue('sonos-kuchnia');

    await party.dropStreams();
    await first.getByTestId('collection-fx-oldies').click();
    await expect(second.getByTestId('collections-summary')).toHaveText('1 kolekcja · 2 piosenki');

    await changeOnFirstShowsOnSecond(await openLobbySettings(first), await openLobbySettings(second));
  },
);

test(
  'a change of the music in a game on one TV shows on the other TV, but does not move a slider that the host holds',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { tv: first } = await setUpTable(party, page);
    const second = await party.openTv();
    await startGame(first);
    const firstSettings = await openGameSettings(first);
    const secondSettings = await openGameSettings(second);

    await changeOnFirstShowsOnSecond(firstSettings, secondSettings);
    await firstSettings.getByTestId('speaker').selectOption({ label: 'Sonos Kuchnia' });
    await expect(secondSettings.getByTestId('speaker')).toHaveValue('sonos-kuchnia');

    const held = secondSettings.getByTestId('reveal-volume');
    const box = (await held.boundingBox())!;
    const sent = second.waitForResponse((res) => res.url().endsWith('/api/host/music/reveal-volume'));
    await second.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await second.mouse.down();
    await sent;
    const heldValue = await held.inputValue();
    expect(heldValue).not.toBe('70');
    await expect(firstSettings.getByTestId('reveal-volume')).toHaveValue(heldValue);

    const heard = second.waitForResponse((res) => res.url().endsWith('/api/host/music'));
    await firstSettings.getByTestId('reveal-volume').fill('90');
    await heard;
    await firstSettings.getByTestId('quiet-volume').fill('20');
    await expect(secondSettings.getByTestId('quiet-volume')).toHaveValue('20');
    await expect(held).toHaveValue(heldValue);

    await second.mouse.move(box.x + box.width / 2, box.y + box.height + 200);
    await second.mouse.up();
    await expect(held).toHaveValue('90');
  },
);
