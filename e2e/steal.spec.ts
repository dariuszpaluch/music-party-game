import type { Page } from '@playwright/test';

import { lockIn as lockInPhone } from './partyTable';
import { expect, OPEN_STEAL_MS, startGame, test } from './support';
import { joinAs, setUpTable } from './table';

test.use({ stealMs: OPEN_STEAL_MS });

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
  await startGame(host);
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
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const table = await startThree(page, party);
    test.skip(table.same, 'both gaps are right when the years are equal');
    // A short phone: "Zatwierdź" of the sheet must stay on screen after the gap tap
    const small = { width: 320, height: 520 };
    await table.stealer.setViewportSize(small);

    await lockIn(table.active, table.wrong);

    // The window: countdown and steal button, the active phone only waits
    await expect(table.host.getByTestId('steal-countdown')).toBeVisible();
    await expect(table.host.getByTestId('steal-seconds')).toHaveText(/^\d+$/);
    await expect(table.active.getByTestId('steal-others')).toBeVisible();
    await expect(table.stealer.getByTestId('steal-button')).toBeEnabled();
    await expect(table.host.getByTestId('reveal')).toBeHidden();

    await table.stealer.getByTestId('steal-button').click();
    // "Kradnę!" stops the clock: the TV says who steals, the other phone waits with a disabled button
    await expect(table.host.getByTestId('thief-countdown')).toContainText('Czas stoi…');
    await expect(table.host.getByTestId('thief-countdown')).toContainText(table.stealerName);
    await expect(table.host.getByTestId('steal-countdown')).toBeHidden();
    await expect(table.other.getByTestId('steal-challenger')).toContainText(`${table.stealerName} kradnie…`);
    await expect(table.other.getByTestId('steal-button')).toBeDisabled();
    await expect(table.stealer.getByTestId('steal-ring')).toBeVisible();
    // The gap the active player picked is taken; a free one asks "Tak / Nie"
    await expect(table.stealer.getByTestId('steal-gap-locked')).toBeVisible();
    await table.stealer.getByTestId(`steal-gap-${table.right}`).click();
    await expect(table.stealer.getByTestId('steal-ask')).toContainText('Kradnę tę lukę za 1 żeton?');
    for (const id of ['steal-yes', 'steal-no']) {
      const box = await table.stealer.getByTestId(id).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(small.height);
    }
    await table.stealer.getByTestId('steal-yes').click();

    await expect(table.stealer.getByTestId('steal-done')).toBeVisible();
    await expect(table.stealer.getByTestId('tokens-value')).toHaveText('1 / 5');
    // The steal clock runs on; nobody else can steal in this window
    await expect(table.host.getByTestId('steal-countdown')).toBeVisible();
    await expect(table.host.getByTestId('thief-countdown')).toBeHidden();
    await expect(table.other.getByTestId('steal-button')).toBeDisabled();
    await expect(table.host.getByTestId('steal-gap')).toContainText(table.stealerName);
    await expect(table.host.getByTestId('steal-item')).toContainText(`${table.stealerName} · `);

    // The reveal waits for the end of the window, then the card goes to the stealer
    await expect(table.host.getByTestId('reveal')).toBeHidden();
    await party.endStealWindow();
    await expect(table.host.getByTestId('reveal')).toBeVisible();
    await expect(table.host.getByTestId('reveal-steal-title')).toHaveText(`${table.stealerName} kradnie!`);
    await expect(table.host.getByTestId('reveal-token-lost')).toContainText('−1 żeton');
    await expect(table.stealer.getByTestId('phone-steal-result')).toContainText('Kradzież udana!');
    await expect(table.stealer.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(2);
    await expect(table.other.getByTestId('phone-steal-result')).toContainText(table.stealerName);
  },
);

test('a thief who does not pick in time loses the token and the steal clock runs on', async ({ page, party }) => {
  const table = await startThree(page, party);
  await lockIn(table.active, table.wrong);

  await table.stealer.getByTestId('steal-button').click();
  await expect(table.host.getByTestId('thief-countdown')).toBeVisible();
  await expect(table.stealer.getByTestId('steal-ask')).toBeHidden();
  await party.endClock();

  await expect(table.stealer.getByTestId('steal-timeout')).toBeVisible();
  await expect(table.stealer.getByTestId('tokens-value')).toHaveText('1 / 5');
  await expect(table.host.getByTestId('thief-countdown')).toBeHidden();
  await expect(table.host.getByTestId('steal-countdown')).toBeVisible();
  await expect(table.other.getByTestId('steal-button')).toBeDisabled();
  await party.endStealWindow();
  await expect(table.host.getByTestId('reveal')).toBeVisible();
  await expect(table.host.getByTestId('steal-gap')).toHaveCount(0);
});
