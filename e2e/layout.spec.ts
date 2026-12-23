import type { Page } from '@playwright/test';

import { expect, test } from './support';

const WIDTHS = [320, 393];

const layoutProblems = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;

    if (root.scrollWidth > root.clientWidth) {
      problems.push(`page scrolls sideways: ${root.scrollWidth}px`);
    }

    for (const button of document.querySelectorAll('button')) {
      const { height, width } = button.getBoundingClientRect();

      if (height < 44 || width < 44) {
        problems.push(`button "${button.textContent}" is ${width}x${height}`);
      }

      if (!button.textContent?.trim()) {
        continue;
      }

      if (button.scrollWidth > button.clientWidth) {
        problems.push(`button "${button.textContent}" is cut`);
      }

      const lineHeight = parseFloat(getComputedStyle(button).lineHeight) || 24;
      const range = document.createRange();
      range.selectNodeContents(button);

      if (range.getClientRects().length > 1 && range.getBoundingClientRect().height > lineHeight * 1.5) {
        problems.push(`button "${button.textContent}" breaks into lines`);
      }
    }

    return problems;
  });

test(
  'the join and lobby screens fit a small and a usual phone, in both languages',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    await party.joinByApi('Żółćżółćżó');
    await page.goto('/');

    for (const width of WIDTHS) {
      for (const lang of ['pl', 'en']) {
        await test.step(`join form in ${lang} at ${width} px`, async () => {
          await page.setViewportSize({ width, height: 700 });
          await page.getByRole('radio', { name: lang.toUpperCase(), exact: true }).click();
          await page.getByTestId('join-button').click();
          await expect(page.getByRole('alert')).toBeVisible();
          expect(await layoutProblems(page)).toEqual([]);
        });
      }
    }

    await page.getByTestId('name-input').fill('Abcdefghijklmnop');
    await page.getByTestId('join-button').click();
    await expect(page.getByTestId('phone-lobby')).toBeVisible();

    for (const width of WIDTHS) {
      await test.step(`lobby at ${width} px`, async () => {
        await page.setViewportSize({ width, height: 700 });
        await expect(page.getByRole('radio', { name: 'EN', exact: true })).toBeVisible();
        expect(await layoutProblems(page)).toEqual([]);
      });
    }
  },
);
