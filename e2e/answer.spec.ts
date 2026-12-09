import type { Page } from '@playwright/test';

import { expect, test } from './support';
import { activePhones, collectAnswers, receivedBy, setUpTable } from './table';

/**
 * The song of the current turn, from the e2e server (no browser gets it before the reveal).
 * @param page - Any page of the test: it has the tenant cookie.
 */
const turnCard = async (page: Page): Promise<{ title: string; artist: string }> =>
  (await (await page.request.get('/__e2e/turn-card')).json()) as { title: string; artist: string };

/**
 * Picks the first gap, fills the two fields and locks in (two taps).
 * @param phone - The active phone.
 * @param title - Title to type.
 * @param artist - Artist to type.
 */
const lockInWith = async (phone: Page, title: string, artist: string): Promise<void> => {
  await phone.getByTestId('gap-0').click();
  await phone.getByTestId('answer-title').fill(title);
  await phone.getByTestId('answer-artist').fill(artist);
  await phone.getByTestId('lock-in').click();
  await phone.getByTestId('lock-in-yes').click();
};

test(
  'a right answer wins a token on the TV and the phone, and the host can reject and accept it',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    const answers = {
      host: collectAnswers(host),
      Kasia: collectAnswers(phones.Kasia),
      Ola: collectAnswers(phones.Ola),
    };
    await host.getByTestId('start-game').click();
    const { name, active, other } = await activePhones(host, phones);

    // Two tiles at the top of my turn, and the coins of every player on the TV
    await expect(active.getByTestId('tokens-value')).toHaveText('2 / 5');
    await expect(active.getByTestId('cards-value')).toHaveText('1 / 10');
    await expect(other.getByTestId('tokens-value')).toHaveText('2 / 5');
    await expect(host.getByTestId('tv-player').getByTestId('coins')).toHaveCount(2);
    await expect(host.getByTestId('coins').first()).toHaveAttribute('data-count', '2');

    const card = await turnCard(page);
    const typedTitle = card.title.toUpperCase();
    const typedArtist = card.artist.toLowerCase();
    await active.getByTestId('gap-0').click();
    await active.getByTestId('answer-title').fill(typedTitle);
    await active.getByTestId('answer-artist').fill(typedArtist);
    await active.getByTestId('lock-in').click();
    await expect(active.getByTestId('lock-in-ask-answer')).toHaveText(
      `Tytuł: ${typedTitle} · Wykonawca: ${typedArtist}`,
    );
    // Nothing of the song or the typed answer has reached any screen yet
    for (const received of [
      await receivedBy(host, answers.host),
      await receivedBy(phones.Kasia, answers.Kasia),
      await receivedBy(phones.Ola, answers.Ola),
    ]) {
      [card.title, card.artist, typedTitle, typedArtist].forEach((secret) => expect(received).not.toContain(secret));
    }
    await active.getByTestId('lock-in-yes').click();

    await expect(host.getByTestId('reveal-answer-text')).toHaveText(`„${typedTitle}” · „${typedArtist}”`);
    await expect(host.getByTestId('reveal-token-won')).toBeVisible();
    await expect(host.getByTestId('judge-answer')).toHaveText('Odrzuć');
    await expect(active.getByTestId('phone-answer')).toHaveAttribute('data-correct', 'true');
    await expect(active.getByTestId('phone-token-won')).toBeVisible();
    await expect(active.getByTestId('tokens-value')).toHaveText('3 / 5');
    await expect(other.getByTestId('phone-answer')).toHaveCount(0);
    await expect(other.getByTestId('tokens-value')).toHaveText('2 / 5');

    await host.getByTestId('judge-answer').click();

    await expect(host.getByTestId('judge-answer')).toHaveText('Uznaj');
    await expect(host.getByTestId('reveal-token-won')).toHaveCount(0);
    await expect(active.getByTestId('tokens-value')).toHaveText('2 / 5');
    await expect(active.getByTestId('phone-answer')).toHaveAttribute('data-correct', 'false');

    await host.getByTestId('judge-answer').click();

    await expect(host.getByTestId('judge-answer')).toHaveText('Odrzuć');
    await expect(active.getByTestId('tokens-value')).toHaveText('3 / 5');

    // The next turn shows the coins on the TV: the player who won keeps the token
    await host.getByTestId('next-turn').click();
    await expect(host.getByTestId('tv-player').filter({ hasText: name }).getByTestId('coins')).toHaveAttribute(
      'data-count',
      '3',
    );
  },
);

test('a wrong answer wins nothing until the host accepts it', { tag: '@phone-only' }, async ({ page, party }) => {
  const { host, phones } = await setUpTable(party, page);
  await host.getByTestId('start-game').click();
  const { active } = await activePhones(host, phones);

  await lockInWith(active, 'Zupełnie inna piosenka', 'Ktoś Inny');

  await expect(host.getByTestId('reveal-answer-text')).toHaveText('„Zupełnie inna piosenka” · „Ktoś Inny”');
  await expect(host.getByTestId('reveal-token-won')).toHaveCount(0);
  await expect(active.getByTestId('phone-answer')).toHaveAttribute('data-correct', 'false');
  await expect(active.getByTestId('tokens-value')).toHaveText('2 / 5');
  await expect(host.getByTestId('judge-answer')).toHaveText('Uznaj');

  await host.getByTestId('judge-answer').click();

  await expect(host.getByTestId('reveal-token-won')).toBeVisible();
  await expect(active.getByTestId('tokens-value')).toHaveText('3 / 5');
});

test(
  'a turn without a typed answer says so and has no judge button',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await host.getByTestId('start-game').click();
    const { active } = await activePhones(host, phones);

    await lockInWith(active, '', '');

    await expect(host.getByTestId('reveal-answer-text')).toHaveText('bez odpowiedzi');
    await expect(host.getByTestId('judge-answer')).toHaveCount(0);
    await expect(active.getByTestId('phone-answer')).toHaveCount(0);
    await expect(active.getByTestId('tokens-value')).toHaveText('2 / 5');
  },
);

test(
  'the phone keeps the fields and "Zatwierdź" in reach at 320 px',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await host.getByTestId('start-game').click();
    const { active } = await activePhones(host, phones);
    await active.setViewportSize({ width: 320, height: 504 });

    await active.getByTestId('answer-title').fill('abc');

    expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await expect(active.getByTestId('answer-title')).toBeInViewport();
    await expect(active.getByTestId('lock-in')).toBeInViewport();
    await expect(active.getByTestId('tile-tokens')).toBeVisible();
  },
);
