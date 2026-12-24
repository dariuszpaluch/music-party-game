import type { Page } from '@playwright/test';

import { expect, expectTokens, knowTitle, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

type Table = Awaited<ReturnType<typeof setUpTable>>;

const sayAnswer = async ({ tv, phones }: Table): Promise<Page> => {
  const { active } = await activePhones(tv, phones);
  await active.getByTestId('position-0').click();
  await active.getByTestId('confirm-selection').click();
  await knowTitle(active);
  await active.getByTestId('give-answer').click();
  await expect(tv.getByTestId('verdict-give')).toBeVisible();

  return active;
};

const goToNextTurn = async ({ tv }: Table): Promise<void> => {
  await tv.getByTestId('next-turn').click();
  await expect(tv.getByTestId('reveal')).toBeHidden();
};

const holdTvRequests = async (tv: Page, path: string) => {
  let release = (): void => undefined;
  let sent = 0;
  const released = new Promise<void>((resolve) => (release = resolve));
  await tv.route(`**/api/host/game/${path}`, async (route) => {
    sent += 1;
    await released;
    await route.continue();
  });

  return { sent: () => sent, release };
};

test(
  '"+1 żeton" counts while another host action runs, and "Następny" waits for the Verdict',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const table = await setUpTable(party, page, true);
    const { tv } = table;
    await startGame(tv);

    const player = await sayAnswer(table);
    await tv.getByTestId('verdict-give').click();
    await expectTokens(player, 3);
    await goToNextTurn(table);
    await sayAnswer(table);
    await goToNextTurn(table);

    expect(await sayAnswer(table)).toBe(player);
    const seek = await holdTvRequests(tv, 'seek');
    await tv.getByTestId('seek-forward').click();
    await expect.poll(seek.sent).toBe(1);
    await expect(tv.getByTestId('next-turn')).toBeDisabled();
    const verdict = await holdTvRequests(tv, 'verdict');

    await tv.getByTestId('verdict-give').dblclick();
    await expect.poll(verdict.sent).toBe(1);
    seek.release();
    await expect(tv.getByTestId('seek-forward')).toBeEnabled();
    await expect(tv.getByTestId('next-turn')).toBeDisabled();
    verdict.release();

    await expectTokens(player, 4);
    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'given');
    await expect(tv.getByTestId('next-problem')).toHaveCount(0);
    expect(verdict.sent()).toBe(1);
    await goToNextTurn(table);
    await expectTokens(player, 4);
  },
);

test(
  'the TV says why a Verdict did not count when the next Turn came first, until the next host action',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const table = await setUpTable(party, page, true);
    const { tv } = table;
    await startGame(tv);
    const player = await sayAnswer(table);
    const verdict = await holdTvRequests(tv, 'verdict');
    await tv.getByTestId('verdict-give').click();
    await expect.poll(verdict.sent).toBe(1);

    expect((await page.request.post('/api/host/game/next', { data: {} })).status()).toBe(204);
    await expect(tv.getByTestId('reveal')).toBeHidden();
    verdict.release();

    await expect(tv.getByTestId('next-problem')).toHaveText('Ta tura już minęła. Spróbuj jeszcze raz.');
    await expectTokens(player, 2);

    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();
    await expect(tv.getByTestId('verdict-give')).toBeVisible();
    await expect(tv.getByTestId('next-problem')).toHaveCount(0);
    await tv.getByTestId('verdict-give').click();
    await expectTokens(player, 3);
  },
);

test.describe('with motion', () => {
  test.use({ motion: true });

  test(
    '"+1 żeton" lights the sign under the Timeline, the cards do not move, and a Token flies to the player',
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const table = await setUpTable(party, page, true);
      const { tv } = table;
      await startGame(tv);
      const { active, name } = await activePhones(tv, table.phones);
      await active.getByTestId('position-0').click();
      await active.getByTestId('confirm-selection').click();
      await knowTitle(active);
      await active.getByTestId('give-answer').click();
      await tv.getByTestId('reveal-skip').click();
      const answer = tv.getByTestId('reveal-answer');
      await expect(tv.getByTestId('verdict-give')).toBeVisible();
      const before = await answer.boundingBox();

      await tv.getByTestId('verdict-give').click();

      const sign = tv.getByTestId('known-answer-sign');
      await expect(sign.getByRole('img', { name: 'ZNA TYTUŁ!' })).toBeVisible();
      expect(await answer.boundingBox()).toEqual(before);
      const flying = tv.getByTestId('known-answer-token');
      await expect(flying).toBeVisible();
      const { x, y } = await flying.evaluate((token) => {
        token.getAnimations().forEach((move) => move.finish());
        const { left, top, width, height } = token.getBoundingClientRect();

        return { x: left + width / 2, y: top + height / 2 };
      });
      const tokens = tv.getByTestId('tv-player').filter({ hasText: name }).locator('[data-tokens]');
      const target = (await tokens.boundingBox())!;
      expect(Math.abs(x - (target.x + target.width / 2))).toBeLessThan(3);
      expect(Math.abs(y - (target.y + target.height / 2))).toBeLessThan(3);
      await expect(sign).toHaveCount(0);
      await expect(tv.getByTestId('reveal-token-won')).toBeVisible();
      expect(await answer.boundingBox()).toEqual(before);
    },
  );
});
