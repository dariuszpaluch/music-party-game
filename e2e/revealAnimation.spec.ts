import type { Locator } from '@playwright/test';

import { giveAnswer } from './partyTable';
import { expect, expectTokens, knowTitle, OPEN_STEAL_MS, test } from './support';
import { startThree } from './table';

const TV_CLOCK_STOPS_IN_MS = 2_000;

const centerOf = async (target: Locator): Promise<{ x: number; y: number }> => {
  const { x, y, width, height } = (await target.boundingBox())!;

  return { x: x + width / 2, y: y + height / 2 };
};

const topAt = ({ x, y }: { x: number; y: number }): string | undefined =>
  document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-testid]')?.dataset.testid;

test.use({ stealMs: OPEN_STEAL_MS });

test.describe('with motion', () => {
  test.use({ motion: true });

  test(
    'a right position plays the hit show, and "Dalej" opens the summary with the count-up',
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const table = await startThree(page, party);
      await table.active.getByTestId(`position-${table.right}`).click();
      await table.active.getByTestId('confirm-selection').click();
      await knowTitle(table.active);
      await giveAnswer(table.active);
      await party.endStealWindow();

      const show = table.tv.getByTestId('reveal-animation');
      await expect(show).toHaveAttribute('data-kind', 'hit');
      await expect(table.tv.getByRole('img', { name: 'TRAFIONE!' })).toBeVisible();
      await expect(table.tv.getByRole('img', { name: 'PUDŁO' })).toHaveCount(0);
      await expect(table.tv.getByTestId('reveal')).toHaveCount(0);

      await table.tv.getByTestId('reveal-skip').click();
      await expect(show).toHaveCount(0);
      await expect(table.tv.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
      await expect(table.tv.getByTestId('tv-card-gain')).toHaveCount(1);
      await expect(table.tv.getByTestId('tv-card-gain')).toBeVisible();
    },
  );

  test(
    'a won steal plays the steal show: the card flies to the thief',
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const table = await startThree(page, party);
      test.skip(table.same, 'both positions are right when the years are equal');
      await table.active.getByTestId(`position-${table.wrong}`).click();
      await table.active.getByTestId('confirm-selection').click();
      await knowTitle(table.active);
      await giveAnswer(table.active);
      await table.thief.getByTestId('steal-button').click();
      await table.thief.getByTestId(`steal-position-${table.right}`).click();
      await table.thief.getByTestId('steal-confirm').click();
      await expect(table.tv.getByTestId('steal-position')).toHaveAttribute('data-state', 'confirmed');
      await party.endStealWindow();

      await expect(table.tv.getByTestId('reveal-animation')).toHaveAttribute('data-kind', 'stolen');
      await expect(table.tv.getByRole('img', { name: 'PUDŁO' })).toBeVisible();
      await expect(table.tv.getByRole('img', { name: 'KRADZIEŻ!' })).toBeVisible();
      await expect(table.tv.getByTestId('reveal-animation-steal')).toContainText(table.thiefName);
      await expect(table.tv.getByTestId('reveal-animation-steal').getByRole('img', { name: 'KRADNIE!' })).toBeVisible();
      await expect(table.tv.getByTestId('reveal-animation-steal')).toContainText('+1 karta');
      await table.tv.getByTestId('reveal-skip').click();
      await expect(table.tv.getByTestId('steal-position')).toHaveAttribute('data-state', 'won');
    },
  );

  test(
    'a pause during the show covers it, and the show plays from its start after "Wznów"',
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const { tv, active, right } = await startThree(page, party);
      await active.getByTestId(`position-${right}`).click();
      await active.getByTestId('confirm-selection').click();
      await knowTitle(active);
      await giveAnswer(active);
      await party.endStealWindow();
      await expect(tv.getByTestId('reveal-animation')).toBeVisible();

      expect((await page.request.post('/api/host/game/pause', { data: {} })).status()).toBe(204);
      await expect(tv.getByTestId('paused-cover')).toBeVisible();
      await expect(tv.getByTestId('reveal-animation')).toHaveCount(0);
      await expect(tv.getByTestId('reveal')).toHaveCount(0);

      await tv.getByTestId('pause-toggle').click();
      await expect(tv.getByTestId('paused-cover')).toHaveCount(0);
      await expect(tv.getByTestId('reveal-animation')).toBeVisible();
    },
  );

  test(
    'the notice of a trade shows over the show, clear of the sign, and under the cover of a pause',
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const { tv, active, right } = await startThree(page, party, { deck: 'big' });
      const { title, artist } = (await (await page.request.get('/__e2e/turn-card')).json()) as {
        title: string;
        artist: string;
      };
      await active.getByTestId(`position-${right}`).click();
      await active.getByTestId('confirm-selection').click();
      await knowTitle(active);
      await active.getByTestId('answer-title').fill(title);
      await active.getByTestId('answer-artist').fill(artist);
      await giveAnswer(active);
      await tv.clock.install();
      await tv.clock.pauseAt(Date.now() + TV_CLOCK_STOPS_IN_MS);
      await party.endStealWindow();
      await expectTokens(active, 3);
      await active.getByTestId('trade').click();
      await active.getByTestId('ask-yes').click();

      const notice = tv.getByTestId('trade-notice');
      await expect(notice).toBeVisible();
      await expect(tv.getByTestId('reveal-animation')).toBeVisible();
      expect(await tv.evaluate(topAt, await centerOf(notice))).toBe('trade-notice');
      const noticeBox = (await notice.boundingBox())!;
      const signBox = (await tv.getByRole('img', { name: 'TRAFIONE!' }).boundingBox())!;
      expect(noticeBox.y + noticeBox.height).toBeLessThan(signBox.y);

      expect((await page.request.post('/api/host/game/pause', { data: {} })).status()).toBe(204);
      await expect(tv.getByTestId('paused-cover')).toBeVisible();
      await expect(notice).toBeAttached();
      expect(await tv.evaluate(topAt, await centerOf(notice))).toBe('paused-cover');
    },
  );

  test('a reload on the reveal does not play the show again', { tag: '@phone-only' }, async ({ page, party }) => {
    const table = await startThree(page, party);
    await table.active.getByTestId(`position-${table.right}`).click();
    await table.active.getByTestId('confirm-selection').click();
    await knowTitle(table.active);
    await giveAnswer(table.active);
    await party.endStealWindow();
    await expect(table.tv.getByTestId('reveal-animation')).toBeVisible();

    await table.tv.reload();
    await expect(table.tv.getByTestId('reveal')).toBeVisible();
    await expect(table.tv.getByTestId('reveal-animation')).toHaveCount(0);
  });
});

test.describe('with reduced motion', () => {
  test.use({ stillShow: true });

  test(
    'the TV shows the sign lit and still, then the turn summary',
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const table = await startThree(page, party);
      await table.active.getByTestId(`position-${table.right}`).click();
      await table.active.getByTestId('confirm-selection').click();
      await knowTitle(table.active);
      await giveAnswer(table.active);
      await party.endStealWindow();

      const show = table.tv.getByTestId('reveal-animation');
      await expect(show).toHaveAttribute('data-kind', 'hit');
      await expect(table.tv.getByRole('img', { name: 'TRAFIONE!' })).toBeVisible();
      await expect(show.locator('i')).toHaveCount(0);
      await table.tv.getByTestId('reveal-skip').click();
      await expect(show).toHaveCount(0);
      await expect(table.tv.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
      await expect(table.tv.getByTestId('tv-card-gain')).toBeHidden();
    },
  );
});
