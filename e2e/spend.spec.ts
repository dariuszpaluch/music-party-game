import type { Page } from '@playwright/test';

import { expect, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

/**
 * The title and artist of the current turn, from the e2e server (no browser gets them before the reveal).
 * @param page - Any page of the test: it has the tenant cookie.
 */
const turnCard = async (page: Page): Promise<{ title: string; artist: string }> =>
  (await (await page.request.get('/__e2e/turn-card')).json()) as { title: string; artist: string };

test(
  'skip asks first, costs 1 token and gives a new song while the TV still shows "?"',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await startGame(host);
    const { active, other } = await activePhones(host, phones);
    const before = await turnCard(page);
    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();
    await active.getByTestId('answer-title').fill('Coś');
    // The sheet covers "Pomiń": "Zmień miejsce" closes it, the clock and the gap stay
    await active.getByTestId('sheet-back').click();

    // Skip is for my turn only; trade is off below 3 tokens
    await expect(other.getByTestId('skip')).toHaveCount(0);
    await expect(other.getByTestId('trade')).toBeDisabled();
    await expect(active.getByTestId('trade')).toBeDisabled();

    await active.getByTestId('skip').click();
    await expect(active.getByTestId('spend-ask')).toContainText('Pominąć piosenkę za 1 żeton?');
    await active.getByTestId('spend-no').click();
    await expect(active.getByTestId('spend-ask')).toBeHidden();
    await expect(active.getByTestId('tokens-value')).toHaveText('2 / 5');
    expect((await turnCard(page)).title).toBe(before.title);

    await active.getByTestId('skip').click();
    await active.getByTestId('spend-yes').click();

    await expect(active.getByTestId('tokens-value')).toHaveText('1 / 5');
    await expect(
      host
        .getByTestId('tv-player')
        .getByRole('img', { name: /żetonów/ })
        .first(),
    ).toBeVisible();
    expect((await turnCard(page)).title).not.toBe(before.title);
    await expect(host.getByTestId('mystery-card')).toBeVisible();
    await expect(host.getByTestId('pick-countdown')).toContainText('Wybiera lukę');
    // The gap and the typed answer belonged to the old song
    await expect(active.getByTestId('gap-0')).toHaveAttribute('aria-pressed', 'false');
    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();
    await expect(active.getByTestId('answer-title')).toHaveValue('');
    await active.getByTestId('sheet-back').click();
    await expect(active.getByTestId('skip')).toBeEnabled();

    await active.getByTestId('skip').click();
    await active.getByTestId('spend-yes').click();
    await expect(active.getByTestId('tokens-value')).toHaveText('0 / 5');
    await expect(active.getByTestId('skip')).toBeDisabled();
  },
);

test(
  'a phone trades 3 tokens for a card on another turn, and the TV shows it',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await startGame(host);
    const first = await activePhones(host, phones);
    // A right title and artist win the third token
    const { title, artist } = await turnCard(page);
    await first.active.getByTestId('gap-0').click();
    await first.active.getByTestId('gap-confirm').click();
    await first.active.getByTestId('answer-title').fill(title);
    await first.active.getByTestId('answer-artist').fill(artist);
    await first.active.getByTestId('lock-in').click();
    await expect(first.active.getByTestId('tokens-value')).toHaveText('3 / 5');
    await host.getByTestId('next-turn').click();
    await expect(first.other.getByTestId('my-turn')).toBeVisible();
    const trader = first.active;
    const cards = await trader.getByTestId('my-timeline').getByTestId('phone-card').count();

    await expect(trader.getByTestId('trade')).toBeEnabled();
    await trader.getByTestId('trade').click();
    await expect(trader.getByTestId('spend-ask')).toContainText('Wymienić 3 żetony na kartę?');
    await trader.getByTestId('spend-no').click();
    await expect(trader.getByTestId('tokens-value')).toHaveText('3 / 5');
    await expect(trader.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(cards);

    await trader.getByTestId('trade').click();
    await trader.getByTestId('spend-yes').click();

    await expect(trader.getByTestId('tokens-value')).toHaveText('0 / 5');
    await expect(trader.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(cards + 1);
    await expect(trader.getByTestId('trade')).toBeDisabled();
    await expect(host.getByTestId('trade-notice')).toContainText(`${first.name} wymienia 3 żetony na kartę: `);
    // The card is in the right place: years never go down along the timeline
    const years = await trader
      .getByTestId('my-timeline')
      .locator('[data-testid="phone-card"] span:first-child')
      .allTextContents();
    expect(years.map(Number)).toEqual(years.map(Number).sort((a, b) => a - b));
    // The turn of the other player went on untouched
    await expect(first.other.getByTestId('my-turn')).toBeVisible();
    await expect(host.getByTestId('mystery-card')).toBeVisible();

    // Undo of the trade takes the notice off the TV and the tokens back
    await host.getByTestId('undo').click();
    await host.getByTestId('confirm-yes').click();
    await expect(host.getByTestId('trade-notice')).toBeHidden();
    await expect(trader.getByTestId('tokens-value')).toHaveText('3 / 5');
  },
);
