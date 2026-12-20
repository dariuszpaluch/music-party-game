import type { Page } from '@playwright/test';

import { giveAnswer, prepare } from './partyTable';
import { expect, OPEN_STEAL_MS, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1440, height: 810 },
  { width: 1920, height: 1080 },
];

const footerProblems = (tv: Page): Promise<string[]> =>
  tv.evaluate(() => {
    const problems: string[] = [];
    const footer = document.querySelector('footer');

    if (!footer) {
      return ['no footer'];
    }

    if (footer.scrollWidth > footer.clientWidth) {
      problems.push(`footer scrolls: ${footer.scrollWidth}`);
    }

    const tops = [...footer.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().top));

    if (new Set(tops).size > 1) {
      problems.push(`buttons are not on one row: ${tops.join(',')}`);
    }

    return problems;
  });

for (const size of SIZES) {
  test(
    `the TV footer with the song buttons fits ${size.width}x${size.height}`,
    { tag: '@desktop-only' },
    async ({ page, party }) => {
      const { tv } = await setUpTable(party, page);
      await startGame(tv);
      await tv.setViewportSize(size);
      await expect(tv.getByTestId('repeat-turn')).toBeVisible();

      expect(await footerProblems(tv)).toEqual([]);
    },
  );
}

test(
  'the host steps the volume by 10, seeks the song and repeats the turn, and undo takes the repeat back',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await startGame(tv);
    const value = tv.getByTestId('volume-value');
    await expect(value).toHaveText('25%');

    await tv.getByTestId('volume-up').click();
    await expect(value).toHaveText('35%');
    await tv.getByTestId('volume-down').click();
    await expect(value).toHaveText('25%');
    await tv.getByTestId('seek-forward').click();
    await tv.getByTestId('repeat-turn').click();

    await expect(tv.getByTestId('game-music-problem')).toBeHidden();
    await tv.getByTestId('undo').click();
    await expect(tv.getByTestId('confirm-dialog')).toContainText('powtórzenie tury');
    await tv.getByTestId('confirm-yes').click();
    await expect(tv.getByTestId('confirm-dialog')).toBeHidden();
    await expect(tv.getByTestId('undo')).toBeDisabled();
  },
);

test(
  'the music bar shows the song time, pauses with the record, and skips the song for good',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await startGame(tv);
    const bar = tv.getByRole('group', { name: 'Sterowanie piosenką' });
    await expect(bar).toContainText('Gra teraz');
    await expect(tv.getByTestId('song-status')).toHaveText(/^0:3\d$/);
    await tv.getByTestId('seek-forward').click();
    await expect(tv.getByTestId('song-status')).toHaveText(/^0:4\d$/);

    await tv.getByTestId('pause-toggle').click();
    await expect(bar).toContainText('Pauza');
    await expect(tv.getByTestId('pause-toggle')).toHaveText('Wznów');
    await tv.getByTestId('pause-toggle').click();
    await expect(tv.getByTestId('pause-toggle')).toHaveText('Pauza');

    await expect(tv.getByTestId('players-open')).toHaveCount(0);
    await expect(tv.getByTestId('omit-song')).toContainText('na stałe');
    await tv.getByTestId('omit-song').click();
    await expect(tv.getByTestId('game-music-problem')).toBeHidden();
    await expect(tv.getByTestId('undo')).toBeEnabled();
  },
);

test(
  'at the reveal the status says "odsłona" and the skip button is gone',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await startGame(tv);
    await party.endClock();
    await expect(tv.getByTestId('tv-game')).toHaveAttribute('data-step', 'revealed');
    await expect(tv.getByTestId('song-status')).toHaveText(/^odsłona · \d:\d\d$/);
    await expect(tv.getByTestId('omit-song')).toHaveCount(0);
  },
);

const SEEKS_PAST_TEN_MINUTES = 38;

test(
  'the song time has a fixed room: the music bar buttons do not move while the time counts past 10:00',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await startGame(tv);
    await party.endClock();
    await expect(tv.getByTestId('tv-game')).toHaveAttribute('data-step', 'revealed');
    await tv.getByTestId('auto-advance-stop').click();
    const bar = tv.getByRole('group', { name: 'Sterowanie piosenką' });
    const buttonsX = (): Promise<string> =>
      bar.evaluate((group) => [...group.querySelectorAll('button')].map((b) => b.getBoundingClientRect().x).join(','));
    const seek = tv.getByTestId('seek-forward');
    const first = await buttonsX();
    const seen = new Set([first]);

    for (let seeks = 0; seeks < SEEKS_PAST_TEN_MINUTES; seeks++) {
      await seek.click();
      await expect(seek).toBeEnabled();
      seen.add(await buttonsX());
    }

    await expect(tv.getByTestId('song-status')).toHaveText(/^odsłona · 1\d:\d\d$/);
    expect([...seen]).toEqual([first]);
  },
);

test(
  'during the steal window the volume buttons still change the Quiet volume, the one that plays',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    await party.setStealMs(OPEN_STEAL_MS);
    const { tv, phones } = await setUpTable(party, page);
    await startGame(tv);
    const { active } = await activePhones(tv, phones);
    await prepare(active, 0);
    await giveAnswer(active);
    await expect(tv.getByTestId('tv-game')).toHaveAttribute('data-step', 'stealing');

    const value = tv.getByTestId('volume-value');
    await expect(value).toHaveText('25%');
    await tv.getByTestId('volume-up').click();
    await expect(value).toHaveText('35%');
  },
);

test(
  'the TV has a full screen button in the top-right corner, and none where the browser has no Fullscreen API',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await startGame(tv);
    await expect(tv.getByTestId('fullscreen-toggle')).toBeVisible();
    const xOf = async (id: string): Promise<number> => (await tv.getByTestId(id).boundingBox())?.x ?? NaN;
    expect(await xOf('fullscreen-toggle')).toBeGreaterThan(await xOf('rules-open'));

    const blind = await party.openTv();
    await blind.addInitScript(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }));
    await blind.reload();
    await expect(blind.getByTestId('tv-game')).toBeVisible();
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
    const { tv } = await setUpTable(party, page);
    await startGame(tv);
    await party.endClock();
    await expect(tv.getByTestId('tv-game')).toHaveAttribute('data-step', 'revealed');
    const value = tv.getByTestId('volume-value');
    await expect(value).toHaveText('50%');

    await tv.getByTestId('volume-up').click();

    await expect(value).toHaveText('60%');
  },
);
