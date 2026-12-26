import type { Page } from '@playwright/test';

import { expect, expectTokens, knowTitle, startGame, test, askStep } from './support';
import { activePhones, collectAnswers, receivedBy, setUpTable } from './table';

const turnCard = async (page: Page): Promise<{ title: string; artist: string }> =>
  (await (await page.request.get('/__e2e/turn-card')).json()) as {
    title: string;
    artist: string;
  };

test(
  'a right typed answer wins the token by itself, with no verdict for the host',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    const answers = {
      tv: collectAnswers(tv),
      Kasia: collectAnswers(phones.Kasia),
      Ola: collectAnswers(phones.Ola),
    };
    await startGame(tv);
    const { name, active, other } = await activePhones(tv, phones);

    await expect(active.getByTestId('phone-tiles')).toHaveCount(0);
    await expect(active.getByTestId('skip')).toBeEnabled();
    await expectTokens(other, 2);
    await expect(tv.getByTestId('tv-player').getByRole('img', { name: /żetonów/ })).toHaveCount(2);
    await expect(tv.getByTestId('tv-player').getByRole('img', { name: '2 z 5 żetonów' })).toHaveCount(2);

    const card = await turnCard(page);
    const typedTitle = card.title.toUpperCase();
    const typedArtist = card.artist.toLowerCase();
    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();
    await knowTitle(active);
    await active.getByTestId('answer-title').fill(typedTitle);
    await active.getByTestId('answer-artist').fill(typedArtist);
    await expect(active.getByTestId('answer-step-clock')).toBeVisible();
    await expect(tv.getByTestId('reveal')).toBeHidden();

    for (const received of [
      await receivedBy(tv, answers.tv),
      await receivedBy(phones.Kasia, answers.Kasia),
      await receivedBy(phones.Ola, answers.Ola),
    ]) {
      [card.title, card.artist, typedTitle, typedArtist].forEach((secret) => expect(received).not.toContain(secret));
    }

    await active.getByTestId('give-answer').click();

    await expect(tv.getByTestId('known-answer-sign')).toBeVisible();
    await expect(tv.getByTestId('reveal-answer-text')).toHaveText(`„${typedTitle}” · „${typedArtist}”`);
    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'given');
    await expect(tv.getByTestId('verdict-give')).toHaveCount(0);
    await expect(tv.getByTestId('verdict-no')).toHaveCount(0);
    await expect(active.getByTestId('phone-token-won')).toHaveText('+1 żeton');
    await expectTokens(active, 3);
    await expect(other.getByTestId('phone-token-won')).toHaveCount(0);
    await expectTokens(other, 2);

    await tv.getByTestId('next-turn').click();
    await expect(
      tv
        .getByTestId('tv-player')
        .filter({ hasText: name })
        .getByRole('img', { name: /żetonów/ }),
    ).toHaveAccessibleName('3 z 5 żetonów');
  },
);

test('the phone keeps the fields and "Wyślij" in reach at 320 px', { tag: '@phone-only' }, async ({ page, party }) => {
  const { tv, phones } = await setUpTable(party, page);
  await startGame(tv);
  const { active } = await activePhones(tv, phones);
  await active.setViewportSize({ width: 320, height: 504 });

  await expect(active.getByTestId('skip')).toBeInViewport();
  await expect(active.getByTestId('confirm-selection')).toBeInViewport();
  await active.getByTestId('position-0').click();
  await active.getByTestId('confirm-selection').click();
  await expect(askStep(active).getByTestId('ask-no')).toBeInViewport();
  await expect(askStep(active).getByTestId('ask-yes')).toBeInViewport();
  expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await knowTitle(active);
  await active.getByTestId('answer-title').fill('abc');

  expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(active.getByTestId('answer-title')).toBeInViewport();
  await expect(active.getByTestId('answer-artist')).toBeInViewport();
  await expect(active.getByTestId('give-answer')).toBeInViewport();

  await expect(active.getByTestId('skip')).toHaveCount(0);
  await expect(active.getByTestId('confirm-selection')).toHaveCount(0);
});

test(
  'an answer said out loud waits for the host: "+1 żeton" gives the token, "Cofnij ruch" takes it back, "Nie" gives none',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    expect(
      (
        await page.request.post('/api/host/game/settings', {
          data: { answerMode: 'voice' },
        })
      ).status(),
    ).toBe(204);
    await startGame(tv);
    const { name, active, other } = await activePhones(tv, phones);

    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();
    await expect(askStep(active)).toContainText('Tak: masz 10 s, żeby powiedzieć na głos.');
    await knowTitle(active);
    await expect(active.getByRole('radio')).toHaveCount(0);
    await expect(active.getByTestId('voice-screen')).toBeVisible();
    await expect(active.getByTestId('voice-screen')).toContainText('Powiedz głośno tytuł i wykonawcę');
    await expect(active.getByTestId('answer-step-clock')).toHaveAccessibleName(/^Zostało \d+ s$/);
    await expect(other.getByTestId('their-turn')).toContainText('Mówi tytuł.');
    await expect(tv.getByTestId('turn-state')).toHaveText(`${name} mówi tytuł`);
    await expect(active.getByTestId('answer-title')).toHaveCount(0);
    await active.setViewportSize({ width: 320, height: 568 });
    await expect(active.getByTestId('answer-step-clock')).toBeInViewport({ ratio: 1 });
    await expect(active.getByTestId('give-answer')).toBeInViewport({ ratio: 1 });
    expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await expect(active.getByTestId('give-answer')).toHaveText('Gotowe');
    await active.getByTestId('give-answer').click();

    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'pending');
    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-mode', 'voice');
    await expect(active.getByTestId('phone-result')).toBeVisible();
    await expect(active.getByTestId('phone-token-won')).toHaveCount(0);
    await expectTokens(active, 2);

    await tv.getByTestId('verdict-give').click();
    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'given');
    await expect(tv.getByTestId('verdict-give')).toHaveCount(0);
    await expectTokens(active, 3);

    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();
    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'pending');
    await expectTokens(active, 2);

    await tv.getByTestId('verdict-no').click();
    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'none');
    await expectTokens(active, 2);
  },
);
