import type { Page } from '@playwright/test';

import { lockIn, prepare } from './partyTable';
import { expect, OPEN_STEAL_MS, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1440, height: 810 },
  { width: 1920, height: 1080 },
];

/**
 * The footer problems: sideways scroll, or buttons that are not on one row.
 * @param host - Host page in a running game.
 */
const footerProblems = (host: Page): Promise<string[]> =>
  host.evaluate(() => {
    const problems: string[] = [];
    const footer = document.querySelector('footer');
    if (!footer) return ['no footer'];
    if (footer.scrollWidth > footer.clientWidth) problems.push(`footer scrolls: ${footer.scrollWidth}`);
    const tops = [...footer.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().top));
    if (new Set(tops).size > 1) problems.push(`buttons are not on one row: ${tops.join(',')}`);
    return problems;
  });

for (const size of SIZES) {
  test(
    `the host footer with the song buttons fits ${size.width}x${size.height}`,
    { tag: '@desktop-only' },
    async ({ page, party }) => {
      const { host } = await setUpTable(party, page);
      await startGame(host);
      await host.setViewportSize(size);
      await expect(host.getByTestId('repeat-turn')).toBeVisible();

      expect(await footerProblems(host)).toEqual([]);
    },
  );
}

test(
  'the host steps the volume by 10, seeks the song and repeats the turn, and undo takes the repeat back',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { host } = await setUpTable(party, page);
    await startGame(host);
    const value = host.getByTestId('volume-value');
    // While players guess the buttons change the guess volume (25% by default), the one that plays now
    await expect(value).toHaveText('25%');

    await host.getByTestId('volume-up').click();
    await expect(value).toHaveText('35%');
    await host.getByTestId('volume-down').click();
    await expect(value).toHaveText('25%');
    await host.getByTestId('seek-forward').click();
    await host.getByTestId('repeat-turn').click();

    await expect(host.getByTestId('game-music-problem')).toBeHidden();
    await host.getByTestId('undo').click();
    await expect(host.getByTestId('confirm-dialog')).toContainText('powtórzenie tury');
    await host.getByTestId('confirm-yes').click();
    await expect(host.getByTestId('confirm-dialog')).toBeHidden();
    await expect(host.getByTestId('undo')).toBeDisabled();
  },
);

test(
  'the music bar shows the song time, pauses with the record, and skips the song for good',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { host } = await setUpTable(party, page);
    await startGame(host);
    const bar = host.getByRole('group', { name: 'Sterowanie piosenką' });
    await expect(bar).toContainText('Gra teraz');
    // The song starts at 30 s (the default of "Piosenka gra od")
    await expect(host.getByTestId('song-status')).toHaveText(/^0:3\d$/);
    await host.getByTestId('seek-forward').click();
    await expect(host.getByTestId('song-status')).toHaveText(/^0:4\d$/);

    await host.getByTestId('pause-toggle').click();
    await expect(bar).toContainText('Pauza');
    await expect(host.getByTestId('pause-toggle')).toHaveText('Wznów');
    await host.getByTestId('pause-toggle').click();
    await expect(host.getByTestId('pause-toggle')).toHaveText('Pauza');

    // "Gracze" moved to the settings window; the footer keeps only undo, settings and next on the right
    await expect(host.getByTestId('players-open')).toHaveCount(0);
    await expect(host.getByTestId('disable-song')).toContainText('wyłączy ją na stałe');
    await host.getByTestId('disable-song').click();
    await expect(host.getByTestId('game-music-problem')).toBeHidden();
    await expect(host.getByTestId('undo')).toBeEnabled();
  },
);

test(
  'at the reveal the status says "odsłona" and the skip button is gone',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { host } = await setUpTable(party, page);
    await startGame(host);
    await party.endClock();
    await expect(host.getByTestId('host-game')).toHaveAttribute('data-step', 'revealed');
    await expect(host.getByTestId('song-status')).toHaveText(/^odsłona · \d:\d\d$/);
    await expect(host.getByTestId('disable-song')).toHaveCount(0);
  },
);

test(
  'during the steal window the volume buttons still change the guess volume, the one that plays',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    await party.setStealMs(OPEN_STEAL_MS);
    const { host, phones } = await setUpTable(party, page);
    await startGame(host);
    const { active } = await activePhones(host, phones);
    await prepare(active, 0);
    await lockIn(active);
    await expect(host.getByTestId('host-game')).toHaveAttribute('data-step', 'stealing');

    const value = host.getByTestId('volume-value');
    await expect(value).toHaveText('25%');
    await host.getByTestId('volume-up').click();
    await expect(value).toHaveText('35%');
  },
);

test(
  'the host screen has a full screen button in the top-right corner, and none where the browser has no Fullscreen API',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { host } = await setUpTable(party, page);
    await startGame(host);
    await expect(host.getByTestId('fullscreen-toggle')).toBeVisible();
    // The last button of the header, after the rules button
    const xOf = async (id: string): Promise<number> => (await host.getByTestId(id).boundingBox())?.x ?? NaN;
    expect(await xOf('fullscreen-toggle')).toBeGreaterThan(await xOf('rules-open'));

    const blind = await party.openHost();
    await blind.addInitScript(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }));
    await blind.reload();
    await expect(blind.getByTestId('host-game')).toBeVisible();
    await expect(blind.getByTestId('fullscreen-toggle')).toHaveCount(0);
  },
);

test(
  'a guest is offered full screen on the join screen until they leave full screen once in the session; the header toggle stays',
  { tag: '@phone-only' },
  async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('fullscreen-card')).toContainText('Graj na pełnym ekranie');
    await expect(page.getByTestId('fullscreen-card-close')).toHaveCount(0);
    await expect(page.getByTestId('fullscreen-toggle')).toBeVisible();

    await page.getByTestId('fullscreen-card-enable').click();
    await expect(page.getByTestId('fullscreen-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('fullscreen-card')).toHaveCount(0);
    await page.getByTestId('fullscreen-toggle').click();
    await expect(page.getByTestId('fullscreen-toggle')).toHaveAttribute('aria-pressed', 'false');
    await page.reload();

    await expect(page.getByTestId('join-button')).toBeVisible();
    await expect(page.getByTestId('fullscreen-card')).toHaveCount(0);
    await expect(page.getByTestId('fullscreen-toggle')).toBeVisible();
  },
);

test(
  'a phone without the Fullscreen API (iPhone Safari) shows neither the card nor the toggle',
  { tag: '@phone-only' },
  async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }));
    await page.goto('/');

    await expect(page.getByTestId('join-button')).toBeVisible();
    await expect(page.getByTestId('fullscreen-card')).toHaveCount(0);
    await expect(page.getByTestId('fullscreen-toggle')).toHaveCount(0);
  },
);

test(
  'at the reveal the volume buttons show and change the maximum volume',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { host } = await setUpTable(party, page);
    await startGame(host);
    await party.endClock();
    await expect(host.getByTestId('host-game')).toHaveAttribute('data-step', 'revealed');
    const value = host.getByTestId('volume-value');
    await expect(value).toHaveText('50%');

    await host.getByTestId('volume-up').click();

    await expect(value).toHaveText('60%');
  },
);
