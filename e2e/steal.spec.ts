import type { Page } from '@playwright/test';

import { lockIn as lockInPhone } from './partyTable';
import { expect, test } from './support';
import { joinAs, setUpTable } from './table';

// Longer than the real 10 s: a click on a phone takes 1-2 s in WebKit on a slow runner, and the stealer needs
// about eight steps before the window closes
const STEAL_MS = 25_000;
// The reveal comes when the window ends, so a wait for it can be as long as the window
const WINDOW_END = { timeout: STEAL_MS };
test.use({ stealMs: STEAL_MS });
// The tests wait for the end of the window, which is longer than the 30 s of the desktop and android projects
test.beforeEach(() => test.slow());

/**
 * Three phones at the table, the game started, and the roles read from the server: who plays, who can steal, and
 * which gap of the active timeline is right for the song.
 * @param page - The first phone.
 * @param party - Fixture.
 */
const startThree = async (page: Page, party: Parameters<Parameters<typeof test>[2]>[0]['party']) => {
  const { host, phones } = await setUpTable(party, page);
  const tomek = await party.openPhone();
  await joinAs(tomek, 'Tomek');
  const all: Record<string, Page> = { ...phones, Tomek: tomek };
  await host.getByTestId('start-game').click();
  const name = ((await host.getByTestId('active-player').textContent()) ?? '').trim();
  const others = Object.keys(all).filter((other) => other !== name);
  const { year } = (await (await page.request.get('/__e2e/turn-card')).json()) as { year: number };
  const startYear = Number(
    await host.getByTestId('tv-timeline').getByTestId('tv-card').locator('span').nth(1).textContent(),
  );
  // Gap 0 is before the only card, gap 1 after it. With the same year both are right.
  const right = year >= startYear ? 1 : 0;
  const wrong = right === 1 ? 0 : 1;
  return {
    host,
    name,
    active: all[name],
    stealer: all[others[0]],
    stealerName: others[0],
    other: all[others[1]],
    right,
    wrong,
    same: year === startYear,
  };
};

/**
 * The active phone locks in a gap.
 * @param active - The active player's phone.
 * @param gap - The gap.
 */
const lockIn = async (active: Page, gap: number): Promise<void> => {
  await active.getByTestId(`gap-${gap}`).click();
  await lockInPhone(active);
};

test(
  'the active player is wrong: another phone steals the right gap and the card flies to it',
  { tag: '@flow' },
  async ({ page, party }) => {
    const table = await startThree(page, party);
    test.skip(table.same, 'both gaps are right when the years are equal');

    await lockIn(table.active, table.wrong);

    // The window: countdown and steal button, the active phone only waits
    await expect(table.host.getByTestId('steal-countdown')).toBeVisible();
    await expect(table.host.getByTestId('steal-seconds')).toHaveText(/^\d+$/);
    await expect(table.active.getByTestId('steal-others')).toBeVisible();
    await expect(table.stealer.getByTestId('steal-button')).toBeEnabled();
    await expect(table.host.getByTestId('reveal')).toBeHidden();

    await table.stealer.getByTestId('steal-button').click();
    // The gap the active player picked is taken; a free one asks "Tak / Nie"
    await expect(table.stealer.getByTestId('steal-gap-locked')).toBeVisible();
    await table.stealer.getByTestId(`steal-gap-${table.right}`).click();
    await expect(table.stealer.getByTestId('steal-ask')).toContainText('Kradnę tę lukę za 1 żeton?');
    await table.stealer.getByTestId('steal-yes').click();

    await expect(table.stealer.getByTestId('steal-done')).toBeVisible();
    await expect(table.stealer.getByTestId('tokens-value')).toHaveText('1 / 5');
    await expect(table.host.getByTestId('steal-gap')).toContainText(table.stealerName);
    await expect(table.host.getByTestId('steal-item')).toContainText(`${table.stealerName} · `);

    // The reveal waits for the end of the window, then the card goes to the stealer
    await expect(table.host.getByTestId('reveal')).toBeVisible(WINDOW_END);
    await expect(table.host.getByTestId('reveal-steal-title')).toHaveText(`${table.stealerName} kradnie!`);
    await expect(table.host.getByTestId('reveal-token-lost')).toContainText('−1 żeton');
    await expect(table.stealer.getByTestId('phone-steal-result')).toContainText('Kradzież udana!');
    await expect(table.stealer.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(2);
    await expect(table.other.getByTestId('phone-steal-result')).toContainText(table.stealerName);
  },
);

test(
  'the active player is right: the steal costs the token and the card stays',
  { tag: '@flow' },
  async ({ page, party }) => {
    const table = await startThree(page, party);

    await lockIn(table.active, table.right);
    await table.stealer.getByTestId('steal-button').click();
    await table.stealer.getByTestId(`steal-gap-${table.wrong}`).click();
    await table.stealer.getByTestId('steal-yes').click();

    await expect(table.host.getByTestId('reveal')).toBeVisible(WINDOW_END);
    await expect(table.host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
    await expect(table.host.getByTestId('reveal-steal')).toHaveAttribute('data-stolen-by', 'none');
    await expect(table.stealer.getByTestId('phone-steal-result')).toContainText('Kradzież nieudana');
    await expect(table.stealer.getByTestId('tokens-value')).toHaveText('1 / 5');
    await expect(table.active.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(2);
  },
);

test(
  'on a short phone the question "Tak / Nie" stays on screen after a gap tap',
  { tag: '@solo-steal' },
  async ({ page, party }) => {
    const table = await startThree(page, party);
    const small = { width: 320, height: 520 };
    await table.stealer.setViewportSize(small);

    await lockIn(table.active, table.wrong);
    await table.stealer.getByTestId('steal-button').click();
    await table.stealer.getByTestId(`steal-gap-${table.right}`).click();

    for (const id of ['steal-yes', 'steal-no']) {
      await expect(table.stealer.getByTestId(id)).toBeVisible();
      const box = await table.stealer.getByTestId(id).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(small.height);
    }
  },
);
