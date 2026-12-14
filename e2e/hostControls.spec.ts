import type { Page } from '@playwright/test';

import { expect, knowTitle, meBar, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

/**
 * Sends a lock-in with the seat token of a phone, as a phone that ignores the disabled button would.
 * @param phone - The phone.
 * @returns the status and the error code of the answer.
 */
const forceLockIn = (phone: Page): Promise<[number, string]> =>
  phone.evaluate(async () => {
    const seat = JSON.parse(localStorage.getItem('music-party-seat') ?? '{}') as { token: string };
    const res = await fetch('/api/player/lock-in', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Player-Token': seat.token,
      },
      body: JSON.stringify({ gap: 0 }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return [res.status, body.error ?? ''];
  });

/**
 * Types a name on a phone and joins a game that is already running (no lobby screen follows).
 * @param phone - Phone page on the join form.
 * @param name - Player name.
 */
const joinLate = async (phone: Page, name: string): Promise<void> => {
  await phone.getByTestId('name-input').fill(name);
  await phone.getByTestId('join-button').click();
  await expect(phone.getByTestId('phone-game')).toBeVisible();
};

/**
 * Opens the "Gracze" window of the host, from the settings window.
 * @param host - Host page.
 */
const openPlayers = async (host: Page): Promise<void> => {
  await host.getByTestId('game-settings-open').click();
  await host.getByTestId('settings-players').click();
  await expect(host.getByTestId('players-dialog')).toBeVisible();
};

/**
 * Removes a player through the "Gracze" window and its confirmation.
 * @param host - Host page.
 * @param name - Player name.
 */
const removeByHost = async (host: Page, name: string): Promise<void> => {
  await openPlayers(host);
  await host.getByTestId('dialog-player').filter({ hasText: name }).getByTestId('remove-player').click();
  await expect(host.getByTestId('confirm-dialog')).toContainText(`Usunąć gracza ${name}?`);
  await host.getByTestId('confirm-yes').click();
  // A removal that went through closes the "Gracze" window too
  await expect(host.getByTestId('confirm-dialog')).toBeHidden();
  await expect(host.getByTestId('players-dialog')).toBeHidden();
  await host.getByTestId('settings-close').click();
};

test(
  'a paused game stops the phones and shows "Pauza" everywhere, and resumes',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await startGame(host);
    const { active, other } = await activePhones(host, phones);
    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();
    await knowTitle(active);

    await host.getByTestId('pause-toggle').click();

    await expect(host.getByTestId('paused-banner')).toContainText('Pauza');
    await expect(active.getByTestId('phone-paused')).toBeVisible();
    await expect(other.getByTestId('phone-paused')).toBeVisible();
    // One screen in place of the task: nothing to tap but "me"
    await expect(active.getByTestId('phone-paused')).toContainText('Host wstrzymał grę.');
    await expect(active.getByTestId('me-bar')).toBeVisible();
    await expect(active.getByTestId('lock-in')).toHaveCount(0);
    await expect(active.getByTestId('gap-1')).toHaveCount(0);
    await expect(host.getByTestId('pause-toggle')).toHaveText('Wznów');
    await expect(host.getByTestId('next-turn')).toBeDisabled();
    // A phone that sends the lock-in anyway is refused by the server
    expect(await forceLockIn(active)).toEqual([400, 'paused']);
    // Still the gap picked before the pause (the title step), not locked in
    await expect(host.getByTestId('title-countdown')).toBeVisible();

    await host.getByTestId('pause-toggle').click();

    await expect(host.getByTestId('paused-banner')).toBeHidden();
    await expect(active.getByTestId('phone-paused')).toBeHidden();
    await active.getByTestId('lock-in').click();
    await expect(host.getByTestId('reveal')).toBeVisible();
  },
);

test(
  'the host removes a player: they leave the TV and the order, and their phone says so',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await startGame(host);
    const { name, active, otherName, other } = await activePhones(host, phones);

    await removeByHost(host, name);

    await expect(active.getByTestId('phone-removed')).toContainText('Zostałeś usunięty z gry');
    await expect(host.getByTestId('tv-player')).toHaveCount(1);
    // It was the removed player's turn: the other one plays at once
    await expect(host.getByTestId('active-player')).toHaveText(otherName);
    await expect(other.getByTestId('my-turn')).toBeVisible();
    await active.setViewportSize({ width: 320, height: 700 });
    expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    // The removed phone keeps the message after a reload, until its owner joins again
    await active.reload();
    await expect(active.getByTestId('phone-removed')).toBeVisible();

    await active.getByTestId('rejoin').click();
    await joinLate(active, name);

    // A new join during the game is a late player: card and 2 tokens at once, the first turn comes next round
    await expect(active.getByTestId('late-banner')).toContainText('Gramy od następnej rundy');
    await expect(meBar(active)).toHaveAccessibleName(/Masz 1 kartę i 2 z 5 żetonów/);
    await expect(active.getByTestId('lock-in')).toBeHidden();
    await expect(host.getByTestId('tv-player')).toHaveCount(2);
    await expect(host.getByTestId('tv-pending')).toHaveText('od następnej rundy');
  },
);

test(
  'the game settings and the header slider change the volume, play the song again and end the game back to the lobby',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host } = await setUpTable(party, page);
    await startGame(host);
    await expect(host.getByTestId('host-game')).toBeVisible();

    // The header slider goes up to 100% also during the guess, and the answer does not move it back
    const headerSaved = host.waitForRequest((req) => req.url().endsWith('/api/host/music/volume'));
    await host.getByTestId('header-volume').fill('100');
    await host.getByTestId('header-volume').dispatchEvent('pointerup');
    expect((await headerSaved).postDataJSON()).toEqual({ percent: 100 });
    await host.waitForResponse((res) => res.url().endsWith('/api/host/music'));
    await expect(host.getByTestId('speaker-status')).toContainText('100%');
    await expect(host.getByTestId('header-volume')).toHaveValue('100');

    await host.getByTestId('game-settings-open').click();
    const dialog = host.getByTestId('game-settings');
    await expect(dialog).toBeVisible();
    // Test would stop the song of the turn
    await expect(dialog.getByTestId('speaker-test')).toHaveCount(0);
    // "Gracze" in the settings opens the players window over it
    await expect(dialog.getByTestId('settings-players')).toContainText('przy stole');
    await dialog.getByTestId('settings-players').click();
    await expect(host.getByTestId('players-dialog')).toBeVisible();
    await host.getByTestId('players-close').click();
    await expect(host.getByTestId('players-dialog')).toBeHidden();
    // Both sliders show the same setting
    const saved = host.waitForRequest((req) => req.url().endsWith('/api/host/music/volume'));
    await dialog.getByTestId('volume').fill('70');
    await dialog.getByTestId('volume').dispatchEvent('pointerup');
    expect((await saved).postDataJSON()).toEqual({ percent: 70 });
    await expect(host.getByTestId('speaker-status')).toContainText('70%');
    await expect(host.getByTestId('header-volume')).toHaveValue('70');
    const guess = host.waitForRequest((req) => req.url().endsWith('/api/host/music/guess-volume'));
    await dialog.getByTestId('guess-volume').fill('30');
    await dialog.getByTestId('guess-volume').dispatchEvent('pointerup');
    expect((await guess).postDataJSON()).toEqual({ percent: 30 });
    await expect(dialog.getByTestId('guess-volume-value')).toHaveText('30%');
    await expect(host.getByTestId('header-volume')).toHaveAttribute('title', /Gdy ktoś zgaduje: 30%/);

    // A time changed during the game is saved; the window shows the saved value after it opens again
    const timeSaved = host.waitForRequest((req) => req.url().endsWith('/api/host/game/settings'));
    await dialog.getByTestId('time-steal').fill('15');
    expect((await timeSaved).postDataJSON()).toEqual({ times: { steal: 15 } });
    await dialog.getByTestId('settings-close').click();
    await host.getByTestId('game-settings-open').click();
    await expect(dialog.getByTestId('time-steal')).toHaveValue('15');

    const replayed = host.waitForResponse((res) => res.url().endsWith('/api/host/game/replay'));
    await dialog.getByTestId('replay-song').click();
    expect((await replayed).status()).toBe(204);

    await dialog.getByTestId('end-game').click();
    await expect(host.getByTestId('confirm-dialog')).toContainText('Zakończyć grę?');
    await host.getByTestId('confirm-yes').click();

    await expect(host.getByTestId('settings')).toBeVisible();
    await expect(host.getByTestId('host-game')).toBeHidden();
    await expect(page.getByTestId('phone-lobby')).toBeVisible();
  },
);
