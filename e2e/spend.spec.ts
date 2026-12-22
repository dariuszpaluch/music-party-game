import type { Page } from '@playwright/test';

import { giveAnswer } from './partyTable';
import { expect, expectTokens, knowTitle, myTimelineYears, OPEN_STEAL_MS, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

const turnCard = async (page: Page): Promise<{ title: string; artist: string }> =>
  (await (await page.request.get('/__e2e/turn-card')).json()) as {
    title: string;
    artist: string;
  };

const expectSkipLeftOfConfirm = async (phone: Page): Promise<void> => {
  const skip = await phone.getByTestId('skip').boundingBox();
  const confirm = await phone.getByTestId('confirm-selection').boundingBox();
  expect(skip && confirm).toBeTruthy();

  if (!skip || !confirm) {
    return;
  }

  expect(skip.y).toBeCloseTo(confirm.y, 0);
  expect(skip.x + skip.width).toBeLessThan(confirm.x);
  expect(skip.width / (skip.width + confirm.width)).toBeCloseTo(0.3, 2);
};

test(
  'skip asks first, costs 1 token and gives a new song while the TV still shows "?"',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page, true);
    await startGame(tv);
    const { active, other } = await activePhones(tv, phones);
    const before = await turnCard(page);
    await expect(other.getByTestId('skip')).toHaveCount(0);
    await expect(other.getByTestId('trade')).toHaveCount(0);
    await expect(active.getByTestId('trade')).toHaveCount(0);

    await active.getByTestId('position-0').click();
    await expectSkipLeftOfConfirm(active);
    await active.getByTestId('skip').click();
    await expect(active.getByTestId('ask')).toContainText('Pominąć piosenkę?');
    await expect(active.getByTestId('ask')).toContainText('-1 żeton');
    await active.getByTestId('ask-no').click();
    await expect(active.getByTestId('ask')).toBeHidden();
    await expect(active.getByTestId('position-0')).toHaveAttribute('aria-pressed', 'true');
    await expect(active.getByTestId('skip')).toBeEnabled();
    await expect(tv.getByTestId('tv-player').getByRole('img', { name: '2 z 5 żetonów' })).toHaveCount(2);
    expect((await turnCard(page)).title).toBe(before.title);

    await active.getByTestId('skip').click();
    await active.getByTestId('ask-yes').click();

    await expect(tv.getByTestId('tv-player').getByRole('img', { name: '1 z 5 żetonów' })).toHaveCount(1);
    expect((await turnCard(page)).title).not.toBe(before.title);
    await expect(tv.getByTestId('mystery-card')).toHaveCount(0);
    await expect(tv.getByTestId('selection-countdown')).toContainText('Wybiera miejsce');
    await expect(active.getByTestId('position-0')).toHaveAttribute('aria-pressed', 'false');
    await expect(active.getByTestId('skip')).toBeEnabled();

    await active.getByTestId('skip').click();
    await active.getByTestId('ask-yes').click();
    await expect(tv.getByTestId('tv-player').getByRole('img', { name: '0 z 5 żetonów' })).toHaveCount(1);
    await expect(active.getByTestId('skip')).toBeDisabled();
    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();
    await knowTitle(active);
    await expect(active.getByTestId('skip')).toHaveCount(0);
  },
);

test(
  'a phone trades 3 tokens for a card on another turn, or on its own turn only after the reveal, and the TV shows it',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page, true);
    await startGame(tv);
    const first = await activePhones(tv, phones);
    const { title, artist } = await turnCard(page);
    await first.active.getByTestId('position-0').click();
    await first.active.getByTestId('confirm-selection').click();
    await knowTitle(first.active);
    await first.active.getByTestId('answer-title').fill(title);
    await first.active.getByTestId('answer-artist').fill(artist);
    await first.active.getByTestId('give-answer').click();
    await expectTokens(first.active, 3);
    await tv.getByTestId('next-turn').click();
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
    await expect(tv.getByTestId('trade-notice')).toContainText(`${first.name} wymienia 3 żetony na kartę: `);
    const years = await myTimelineYears(trader);
    expect(years).toHaveLength(cards + 1);
    expect(years).toEqual([...years].sort((a, b) => a - b));
    await expect(first.other.getByTestId('my-turn')).toBeVisible();
    await expect(tv.getByTestId('selection-countdown')).toBeVisible();

    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();
    await expect(tv.getByTestId('trade-notice')).toBeHidden();
    await expectTokens(trader, 3);

    await party.endClock();
    await tv.getByTestId('next-turn').click();
    await expect(trader.getByTestId('my-turn')).toBeVisible();
    await expectTokens(trader, 3);
    await expect(trader.getByTestId('trade')).toHaveCount(0);
    await party.endClock();
    await expect(trader.getByTestId('phone-result')).toBeVisible();
    const oldYears = await myTimelineYears(trader);
    await trader.getByTestId('trade').click();
    await trader.getByTestId('ask-yes').click();
    await expectTokens(trader, 0);
    await expect(trader.getByTestId('phone-result')).toBeVisible();
    const notice = tv.getByTestId('trade-notice');
    await expect(notice).toContainText(`${first.name} wymienia 3 żetony na kartę: `);
    const newYear = Number((await notice.textContent())?.match(/(\d{4}) ·/)?.[1]);
    expect(await myTimelineYears(trader)).toEqual([...oldYears, newYear].sort((a, b) => a - b));
  },
);

test(
  'another phone trades in the steal window, and the active player has no trade after the Answer',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page, true);
    await startGame(tv);
    const first = await activePhones(tv, phones);
    const { title, artist } = await turnCard(page);
    await first.active.getByTestId('position-0').click();
    await first.active.getByTestId('confirm-selection').click();
    await knowTitle(first.active);
    await first.active.getByTestId('answer-title').fill(title);
    await first.active.getByTestId('answer-artist').fill(artist);
    await first.active.getByTestId('give-answer').click();
    await expectTokens(first.active, 3);
    await party.setStealMs(OPEN_STEAL_MS);
    await tv.getByTestId('next-turn').click();
    const [trader, active] = [first.active, first.other];
    await expect(active.getByTestId('my-turn')).toBeVisible();
    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();
    await knowTitle(active);
    await giveAnswer(active);
    await expect(trader.getByTestId('steal-button')).toBeVisible();
    await expect(active.getByTestId('trade')).toHaveCount(0);
    const cardCount = tv.getByTestId('tv-player').filter({ hasText: first.name }).getByTestId('tv-card-count');
    const cards = Number(await cardCount.textContent());

    await trader.getByTestId('trade').click();
    await trader.getByTestId('ask-yes').click();

    await expectTokens(trader, 0);
    await expect(tv.getByTestId('trade-notice')).toContainText(`${first.name} wymienia 3 żetony na kartę: `);
    await expect(cardCount).toHaveText(String(cards + 1));
    await expect(active.getByTestId('trade')).toHaveCount(0);
  },
);
