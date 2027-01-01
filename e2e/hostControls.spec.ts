import type { Page } from '@playwright/test';

import { expect, knowTitle, meBar, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

const forceAnswer = (phone: Page): Promise<[number, string]> =>
  phone.evaluate(async () => {
    const joinedPlayer = JSON.parse(localStorage.getItem('music-party-player-key') ?? '{}') as { playerKey: string };
    const res = await fetch('/api/player/answer', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Player-Key': joinedPlayer.playerKey,
      },
      body: JSON.stringify({ position: 0 }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };

    return [res.status, body.error ?? ''];
  });

const joinRunningGame = async (phone: Page, name: string): Promise<void> => {
  await phone.getByTestId('name-input').fill(name);
  await phone.getByTestId('join-button').click();
  await expect(phone.getByTestId('phone-game')).toBeVisible();
};

const openPlayers = async (tv: Page): Promise<void> => {
  await tv.getByTestId('game-settings-open').click();
  await tv.getByTestId('settings-players').click();
  await expect(tv.getByTestId('players-dialog')).toBeVisible();
};

const pickSpeaker = async (tv: Page, label: string): Promise<void> => {
  await tv.getByTestId('game-settings-open').click();
  const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await tv.getByTestId('speaker').selectOption({ label });
  await picked;
  await tv.getByTestId('settings-close').click();
};

const removeByHost = async (tv: Page, name: string): Promise<void> => {
  await openPlayers(tv);
  await tv.getByTestId('dialog-player').filter({ hasText: name }).getByTestId('remove-player').click();
  await expect(tv.getByTestId('confirm-dialog')).toContainText(`Usunąć: ${name}?`);
  await tv.getByTestId('confirm-yes').click();
  await expect(tv.getByTestId('confirm-dialog')).toBeHidden();
  await expect(tv.getByTestId('players-dialog')).toBeHidden();
  await tv.getByTestId('settings-close').click();
};

test(
  'a paused game stops the phones and shows "Pauza" everywhere, and resumes',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    await startGame(tv);
    const { active, other } = await activePhones(tv, phones);
    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();
    await knowTitle(active);

    await tv.getByTestId('pause-toggle').click();

    await expect(tv.getByTestId('paused-cover')).toContainText('Pauza');
    await expect(active.getByTestId('phone-paused')).toBeVisible();
    await expect(other.getByTestId('phone-paused')).toBeVisible();
    await expect(active.getByTestId('phone-paused')).toContainText('Host wstrzymał grę.');
    await expect(active.getByTestId('me-bar')).toBeVisible();
    await expect(active.getByTestId('give-answer')).toHaveCount(0);
    await expect(active.getByTestId('position-1')).toHaveCount(0);
    await expect(tv.getByTestId('pause-toggle')).toHaveText('Wznów');
    await expect(tv.getByTestId('next-turn')).toBeDisabled();
    expect(await forceAnswer(active)).toEqual([400, 'paused']);

    await tv.getByTestId('pause-toggle').click();

    await expect(tv.getByTestId('paused-cover')).toBeHidden();
    await expect(active.getByTestId('phone-paused')).toBeHidden();
    await active.getByTestId('give-answer').click();
    await expect(tv.getByTestId('reveal')).toBeVisible();
  },
);

test(
  'the host opens the rules and the settings over the pause, and the keyboard stays on the pause button',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await startGame(tv);
    const toggle = tv.getByTestId('pause-toggle');

    await toggle.press('Enter');
    await expect(tv.getByTestId('paused-cover')).toBeVisible();
    await expect(toggle).toBeFocused();

    await tv.getByTestId('rules-open').click();
    await tv.getByTestId('rules-animation').click();
    await tv.getByTestId('intro-back-to-rules').click();
    await tv.getByTestId('rules-close').click();
    await expect(tv.getByTestId('rules-screen')).toHaveCount(0);

    const fullscreen = tv.getByTestId('fullscreen-toggle');
    await fullscreen.click();
    await expect(fullscreen).toHaveAccessibleName('Wyjdź z pełnego ekranu');
    await expect(fullscreen).not.toHaveAttribute('aria-pressed');
    await fullscreen.click();
    await expect(fullscreen).toHaveAccessibleName('Pełny ekran');

    await openPlayers(tv);
    await tv.getByTestId('players-close').click();
    await tv.getByTestId('end-game').click();
    await tv.getByTestId('confirm-no').click();
    await tv.getByTestId('settings-close').click();

    await toggle.press('Enter');
    await expect(tv.getByTestId('paused-cover')).toHaveCount(0);
    await expect(toggle).toBeFocused();
  },
);

test(
  'a pause from another screen moves the keyboard from the covered board to "Wznów"',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    await startGame(tv);
    const { active } = await activePhones(tv, phones);
    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();
    await knowTitle(active);
    await active.getByTestId('give-answer').click();
    await tv.getByTestId('verdict-no').focus();

    expect((await page.request.post('/api/host/game/pause', { data: {} })).status()).toBe(204);

    await expect(tv.getByTestId('paused-cover')).toBeVisible();
    await expect(tv.getByTestId('pause-toggle')).toBeFocused();
    await tv.getByTestId('pause-toggle').press('Enter');
    await tv.getByTestId('verdict-no').click();
    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'none');
  },
);

test(
  'the host removes a player: they leave the TV and the order, and their phone says so',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page, true);
    await startGame(tv);
    const { name, active, otherName, other } = await activePhones(tv, phones);

    await removeByHost(tv, name);

    await expect(active.getByTestId('phone-removed')).toContainText('Zostałeś usunięty z gry');
    await expect(tv.getByTestId('tv-player')).toHaveCount(1);
    await expect(tv.getByTestId('active-player')).toHaveText(otherName);
    await expect(other.getByTestId('my-turn')).toBeVisible();
    await active.setViewportSize({ width: 320, height: 700 });
    expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await active.reload();
    await expect(active.getByTestId('phone-removed')).toBeVisible();

    await active.getByTestId('rejoin').click();
    await joinRunningGame(active, name);

    await expect(active.getByTestId('turn-skip-banner')).toContainText('Gramy od następnej rundy');
    await expect(meBar(active)).toHaveAccessibleName(/Masz 1 kartę i 2 z 5 żetonów/);
    await expect(active.getByTestId('give-answer')).toBeHidden();
    await expect(tv.getByTestId('tv-player')).toHaveCount(2);
    await expect(tv.getByTestId('tv-turn-skip')).toHaveText('od następnej rundy');
  },
);

test(
  'the game settings change the volume, play the song again and end the game back to the lobby; the header has no volume slider',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await startGame(tv);
    await expect(tv.getByTestId('tv-game')).toBeVisible();

    await expect(tv.getByTestId('tv-game').locator('header').getByRole('slider')).toHaveCount(0);

    await tv.getByTestId('game-settings-open').click();
    const dialog = tv.getByTestId('game-settings');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('speaker-test')).toHaveCount(0);
    await expect(dialog.getByTestId('settings-players')).toContainText('przy stole');
    await dialog.getByTestId('settings-players').click();
    await expect(tv.getByTestId('players-dialog')).toBeVisible();
    await tv.getByTestId('players-close').click();
    await expect(tv.getByTestId('players-dialog')).toBeHidden();
    const saved = tv.waitForRequest((req) => req.url().endsWith('/api/host/music/reveal-volume'));
    await dialog.getByTestId('reveal-volume').fill('70');
    await dialog.getByTestId('reveal-volume').dispatchEvent('pointerup');
    expect((await saved).postDataJSON()).toEqual({ percent: 70 });
    await expect(dialog.getByTestId('reveal-volume-value')).toHaveText('70%');
    const quiet = tv.waitForRequest((req) => req.url().endsWith('/api/host/music/quiet-volume'));
    await dialog.getByTestId('quiet-volume').fill('30');
    await dialog.getByTestId('quiet-volume').dispatchEvent('pointerup');
    expect((await quiet).postDataJSON()).toEqual({ percent: 30 });
    await expect(dialog.getByTestId('quiet-volume-value')).toHaveText('30%');

    const timeSaved = tv.waitForRequest((req) => req.url().endsWith('/api/host/game/settings'));
    await dialog.getByTestId('time-steal').fill('15');
    expect((await timeSaved).postDataJSON()).toEqual({ times: { steal: 15 } });
    await dialog.getByTestId('settings-close').click();
    await tv.getByTestId('game-settings-open').click();
    await expect(dialog.getByTestId('time-steal')).toHaveValue('15');

    const replayed = tv.waitForResponse((res) => res.url().endsWith('/api/host/game/replay-song'));
    await dialog.getByTestId('replay-song').click();
    expect((await replayed).status()).toBe(204);

    await dialog.getByTestId('end-game').click();
    await expect(tv.getByTestId('confirm-dialog')).toContainText('Zakończyć grę?');
    await tv.getByTestId('confirm-yes').click();

    await expect(tv.getByTestId('settings')).toBeVisible();
    await expect(tv.getByTestId('tv-game')).toBeHidden();
    await expect(page.getByTestId('phone-lobby')).toBeVisible();
  },
);

test(
  '"Spróbuj ponownie" is locked during a Pause, and a working Speaker picked after it plays the Song',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await startGame(tv);
    await pickSpeaker(tv, 'Sonos Łazienka');
    await tv.getByTestId('omit-song').click();
    const problem = tv.getByTestId('game-music-problem');
    const retry = tv.getByTestId('retry-music');
    await expect(problem).toContainText('Nie widzę tego głośnika');
    await expect(retry).toBeEnabled();

    await tv.getByTestId('pause-toggle').click();
    await expect(tv.getByTestId('paused-cover')).toBeVisible();
    await expect(retry).toBeDisabled();

    await tv.getByTestId('pause-toggle').click();
    await expect(tv.getByTestId('paused-cover')).toBeHidden();
    await expect(problem).toBeVisible();
    await expect(retry).toBeEnabled();
    await pickSpeaker(tv, 'Sonos Salon');

    await expect(problem).toBeHidden();
    expect((await party.speakerCalls()).at(-1)).toMatchObject({ action: 'play', deviceId: 'sonos-salon' });
  },
);
