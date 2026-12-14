import type { Page } from '@playwright/test';

import { expect, startGame, test } from './support';
import { activePhones, setUpTable } from './table';
import { prepare } from './partyTable';

const WIDTHS = [320, 393];

/**
 * Layout rules of a phone screen: no sideways scroll, no button text broken or cut, touch targets >= 44 px.
 * @param page - Phone page.
 * @returns the problems found.
 */
const layoutProblems = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) problems.push(`page scrolls sideways: ${root.scrollWidth}px`);
    for (const button of document.querySelectorAll('button')) {
      const { height, width } = button.getBoundingClientRect();
      if (height < 44 || width < 44) problems.push(`button "${button.textContent}" is ${width}x${height}`);
      // An icon-only button (an avatar with its check mark) has no text to cut or break
      if (!button.textContent?.trim()) continue;
      if (button.scrollWidth > button.clientWidth) problems.push(`button "${button.textContent}" is cut`);
      const lineHeight = parseFloat(getComputedStyle(button).lineHeight) || 24;
      const range = document.createRange();
      range.selectNodeContents(button);
      if (range.getClientRects().length > 1 && range.getBoundingClientRect().height > lineHeight * 1.5)
        problems.push(`button "${button.textContent}" breaks into lines`);
    }
    return problems;
  });

for (const width of WIDTHS) {
  test(
    `the join and lobby screens fit a ${width} px phone, in both languages`,
    { tag: '@phone-only' },
    async ({ page, party }) => {
      await page.setViewportSize({ width, height: 700 });
      await party.joinByApi('Żółćżółćżó');
      await page.goto('/');
      for (const lang of ['pl', 'en']) {
        await page.getByRole('radio', { name: lang.toUpperCase(), exact: true }).click();
        await page.getByTestId('join-button').click();
        await expect(page.getByRole('alert')).toBeVisible();
        expect(await layoutProblems(page), `join ${lang}`).toEqual([]);
      }

      await page.getByTestId('name-input').fill('Abcdefghijklmnop');
      await page.getByTestId('join-button').click();
      await expect(page.getByTestId('phone-lobby')).toBeVisible();
      await expect(page.getByRole('radio', { name: 'EN', exact: true })).toBeVisible();
      expect(await layoutProblems(page), 'lobby').toEqual([]);
    },
  );
}

for (const width of WIDTHS) {
  test(
    `the neighbour card in the title sheet keeps its year and artist inside on a ${width} px phone`,
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const { host, phones } = await setUpTable(party, page);
      await startGame(host);
      const { active } = await activePhones(host, phones);
      await active.setViewportSize({ width, height: 700 });
      await prepare(active, 1);

      const card = active.getByTestId('sheet-neighbour');
      const cardBox = await card.boundingBox();
      // The row must not shrink the card to its text: the design size is 88 px, 84 at 320 px
      expect(cardBox!.width, 'card width').toBeGreaterThanOrEqual(80);
      for (const part of ['neighbourYear', 'neighbourArtist']) {
        const text = card.locator(`[class*="${part}"]`);
        const box = await text.boundingBox();
        expect(box!.x, `${part} left`).toBeGreaterThanOrEqual(cardBox!.x);
        expect(box!.x + box!.width, `${part} right`).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 0.5);
        // The text itself (an italic overhang included) is not wider than its box
        expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth), `${part} is cut`).toBe(true);
      }
    },
  );
}
