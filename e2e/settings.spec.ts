import { expect, test } from './support';

test(
  'the host sets the times, the song start, the answer mode and the target in the lobby settings, and they stay after a reload',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    await expect(host.getByTestId('target-summary')).toHaveText('Gramy do 10 kart');
    await host.getByTestId('settings-open').click();
    const dialog = host.getByTestId('lobby-settings');
    await expect(dialog.getByTestId('time-gapPick')).toHaveValue('60');
    await expect(dialog.getByTestId('time-autoNext')).toHaveValue('20');
    await expect(dialog.getByRole('radio', { name: 'Wpisywany' })).toBeChecked();
    await expect(dialog.getByTestId('song-start-value')).toHaveText('30 s');

    const timeSaved = host.waitForResponse((res) => res.url().endsWith('/api/host/game/settings'));
    await dialog.getByTestId('time-gapPick').fill('90');
    expect((await timeSaved).status()).toBe(204);
    // A time out of 5-180 s is not saved and goes back to the saved value
    await expect(dialog.getByTestId('time-titleVoice')).toHaveValue('10');
    await expect(dialog.getByTestId('time-titleType')).toHaveValue('20');
    await dialog.getByTestId('time-titleType').fill('2');
    await dialog.getByTestId('time-titleType').blur();
    await expect(dialog.getByTestId('time-titleType')).toHaveValue('20');
    await dialog.getByRole('radio', { name: 'Na głos' }).click();
    await expect(dialog.getByRole('radio', { name: 'Na głos' })).toBeChecked();
    const songStartSaved = host.waitForResponse((res) => res.url().endsWith('/api/host/game/settings'));
    await dialog.getByTestId('song-start').fill('0');
    expect((await songStartSaved).status()).toBe(204);
    const targetSaved = host.waitForResponse((res) => res.url().endsWith('/api/host/game/target'));
    await dialog.getByTestId('target').fill('7');
    await targetSaved;
    await expect(dialog.getByTestId('years')).toBeVisible();
    await dialog.getByTestId('settings-close').click();
    await expect(host.getByTestId('target-summary')).toHaveText('Gramy do 7 kart');

    await host.reload();
    await host.getByTestId('settings-open').click();
    await expect(dialog.getByTestId('time-gapPick')).toHaveValue('90');
    await expect(dialog.getByTestId('time-titleVoice')).toHaveValue('10');
    await expect(dialog.getByTestId('time-titleType')).toHaveValue('20');
    await expect(dialog.getByRole('radio', { name: 'Na głos' })).toBeChecked();
    await expect(dialog.getByTestId('target-value')).toHaveText('7 kart');
    await expect(dialog.getByTestId('song-start-value')).toHaveText('0 s');
  },
);

test(
  'the settings window has "Gracze" with the number at the table, and it opens the players window',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    await party.joinByApi('Kasia');
    await party.joinByApi('Ola');
    await host.getByTestId('settings-open').click();
    const dialog = host.getByTestId('lobby-settings');
    await expect(dialog.getByTestId('settings-players')).toHaveText('Gracze2 przy stole');
    await dialog.getByTestId('settings-players').click();
    await expect(host.getByTestId('players-dialog').getByTestId('dialog-player')).toHaveCount(2);
    await host.getByTestId('players-close').click();
    await expect(host.getByTestId('players-dialog')).toBeHidden();
    await expect(dialog).toBeVisible();
  },
);
