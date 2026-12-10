import { expect, test } from './support';

test(
  'the host sets the times, the answer mode and the target in the lobby settings, and they stay after a reload',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    await expect(host.getByTestId('target-summary')).toHaveText('Gramy do 10 kart');
    await host.getByTestId('settings-open').click();
    const dialog = host.getByTestId('lobby-settings');
    await expect(dialog.getByTestId('time-gapPick')).toHaveValue('60');
    await expect(dialog.getByTestId('time-autoNext')).toHaveValue('20');
    await expect(dialog.getByTestId('answer-mode-type')).toHaveAttribute('aria-pressed', 'true');

    const timeSaved = host.waitForResponse((res) => res.url().endsWith('/api/host/game/settings'));
    await dialog.getByTestId('time-gapPick').fill('90');
    expect((await timeSaved).status()).toBe(204);
    // A time out of 5-180 s is not saved and goes back to the saved value
    await dialog.getByTestId('time-title').fill('2');
    await dialog.getByTestId('time-title').blur();
    await expect(dialog.getByTestId('time-title')).toHaveValue('20');
    await dialog.getByTestId('answer-mode-voice').click();
    await expect(dialog.getByTestId('answer-mode-voice')).toHaveAttribute('aria-pressed', 'true');
    const targetSaved = host.waitForResponse((res) => res.url().endsWith('/api/host/game/target'));
    await dialog.getByTestId('target').fill('7');
    await targetSaved;
    await expect(dialog.getByTestId('years')).toBeVisible();
    await dialog.getByTestId('settings-close').click();
    await expect(host.getByTestId('target-summary')).toHaveText('Gramy do 7 kart');

    await host.reload();
    await host.getByTestId('settings-open').click();
    await expect(dialog.getByTestId('time-gapPick')).toHaveValue('90');
    await expect(dialog.getByTestId('time-title')).toHaveValue('20');
    await expect(dialog.getByTestId('answer-mode-voice')).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.getByTestId('target-value')).toHaveText('7 kart');
  },
);
