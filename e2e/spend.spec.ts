import type { Page } from '@playwright/test';

import { expect, expectTokens, knowTitle, myTimelineYears, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

/**
 * The title and artist of the current turn, from the e2e server (no browser gets them before the reveal).
 * @param page - Any page of the test: it has the tenant cookie.
 */
const turnCard = async (page: Page): Promise<{ title: string; artist: string }> =>
  (await (await page.request.get('/__e2e/turn-card')).json()) as {
    title: string;
    artist: string;
  };

test(
  'skip asks first, costs 1 token and gives a new song while the TV still shows "?"',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await startGame(host);
    const { active, other } = await activePhones(host, phones);
    const before = await turnCard(page);
    // Skip is on the gap pick of my turn only; trade is not there below 3 tokens and not on my turn
    await expect(other.getByTestId('skip')).toHaveCount(0);
    await expect(other.getByTestId('trade')).toHaveCount(0);
    await expect(active.getByTestId('trade')).toHaveCount(0);

    await active.getByTestId('gap-0').click();
    await active.getByTestId('skip').click();
    await expect(active.getByTestId('ask')).toContainText('Pominąć piosenkę?');
    await expect(active.getByTestId('ask')).toContainText('-1 żeton');
    await active.getByTestId('ask-no').click();
    await expect(active.getByTestId('ask')).toBeHidden();
    await expect(active.getByTestId('gap-0')).toHaveAttribute('aria-pressed', 'true');
    await expect(active.getByTestId('skip')).toBeEnabled();
    await expect(host.getByTestId('tv-player').getByRole('img', { name: '2 z 5 żetonów' })).toHaveCount(2);
    expect((await turnCard(page)).title).toBe(before.title);

    await active.getByTestId('skip').click();
    await active.getByTestId('ask-yes').click();

    await expect(host.getByTestId('tv-player').getByRole('img', { name: '1 z 5 żetonów' })).toHaveCount(1);
    expect((await turnCard(page)).title).not.toBe(before.title);
    await expect(host.getByTestId('mystery-card')).toBeVisible();
    await expect(host.getByTestId('pick-countdown')).toContainText('Wybiera lukę');
    // The gap belonged to the old song
    await expect(active.getByTestId('gap-0')).toHaveAttribute('aria-pressed', 'false');
    await expect(active.getByTestId('skip')).toBeEnabled();

    await active.getByTestId('skip').click();
    await active.getByTestId('ask-yes').click();
    await expect(host.getByTestId('tv-player').getByRole('img', { name: '0 z 5 żetonów' })).toHaveCount(1);
    await expect(active.getByTestId('skip')).toBeDisabled();
    // The title step has no skip
    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();
    await knowTitle(active);
    await expect(active.getByTestId('skip')).toHaveCount(0);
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
    await knowTitle(first.active);
    await first.active.getByTestId('answer-title').fill(title);
    await first.active.getByTestId('answer-artist').fill(artist);
    await first.active.getByTestId('lock-in').click();
    await expect(first.active.getByTestId('tokens-value')).toHaveText('3 / 5');
    await host.getByTestId('next-turn').click();
    await expect(first.other.getByTestId('my-turn')).toBeVisible();
    const trader = first.active;
    const cards = (await myTimelineYears(trader)).length;

    await expect(trader.getByTestId('trade')).toBeEnabled();
    await trader.getByTestId('trade').click();
    await expect(trader.getByTestId('ask')).toContainText('Wymienić 3 żetony na kartę?');
    await expect(trader.getByTestId('their-turn')).toHaveCount(0);
    await trader.getByTestId('ask-no').click();
    await expect(trader.getByTestId('their-turn')).toBeVisible();
    await expectTokens(trader, 3);
    expect(await myTimelineYears(trader)).toHaveLength(cards);

    await trader.getByTestId('trade').click();
    await trader.getByTestId('ask-yes').click();

    await expectTokens(trader, 0);
    await expect(trader.getByTestId('trade')).toHaveCount(0);
    await expect(trader.getByTestId('their-turn')).toBeVisible();
    await expect(host.getByTestId('trade-notice')).toContainText(`${first.name} wymienia 3 żetony na kartę: `);
    // The card is in the right place: years never go down along the timeline
    const years = await myTimelineYears(trader);
    expect(years).toHaveLength(cards + 1);
    expect(years).toEqual([...years].sort((a, b) => a - b));
    // The turn of the other player went on untouched
    await expect(first.other.getByTestId('my-turn')).toBeVisible();
    await expect(host.getByTestId('mystery-card')).toBeVisible();

    // Undo of the trade takes the notice off the TV and the tokens back
    await host.getByTestId('undo').click();
    await host.getByTestId('confirm-yes').click();
    await expect(host.getByTestId('trade-notice')).toBeHidden();
    await expectTokens(trader, 3);
  },
);
