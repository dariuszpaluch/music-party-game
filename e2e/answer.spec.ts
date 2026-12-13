import type { Page } from '@playwright/test';

import { expect, startGame, test } from './support';
import { activePhones, collectAnswers, receivedBy, setUpTable } from './table';

/**
 * The song of the current turn, from the e2e server (no browser gets it before the reveal).
 * @param page - Any page of the test: it has the tenant cookie.
 */
const turnCard = async (page: Page): Promise<{ title: string; artist: string }> =>
  (await (await page.request.get('/__e2e/turn-card')).json()) as { title: string; artist: string };

test(
  'a right typed answer wins the token by itself, with no verdict for the host',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    const answers = {
      host: collectAnswers(host),
      Kasia: collectAnswers(phones.Kasia),
      Ola: collectAnswers(phones.Ola),
    };
    await startGame(host);
    const { name, active, other } = await activePhones(host, phones);

    // My turn has no tiles: the turn bar and the skip button (2 tokens). The other phone shows its tokens in the dock. The TV shows every player's tokens
    await expect(active.getByTestId('phone-tiles')).toHaveCount(0);
    await expect(active.getByTestId('skip')).toBeEnabled();
    await expect(other.getByRole('img', { name: '2 z 5 żetonów' })).toBeVisible();
    await expect(host.getByTestId('tv-player').getByRole('img', { name: /żetonów/ })).toHaveCount(2);
    await expect(host.getByTestId('tv-player').getByRole('img', { name: '2 z 5 żetonów' })).toHaveCount(2);

    const card = await turnCard(page);
    const typedTitle = card.title.toUpperCase();
    const typedArtist = card.artist.toLowerCase();
    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();
    await active.getByTestId('answer-title').fill(typedTitle);
    await active.getByTestId('answer-artist').fill(typedArtist);
    // "Zmień miejsce" closes the sheet and keeps the turn open: the title clock runs on and the typed words stay
    await active.getByTestId('sheet-back').click();
    await expect(active.getByTestId('title-sheet')).toBeHidden();
    await expect(active.getByTestId('my-turn').getByTestId('title-clock')).toBeVisible();
    await expect(host.getByTestId('reveal')).toBeHidden();
    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();
    await expect(active.getByTestId('answer-title')).toHaveValue(typedTitle);
    // Nothing of the song or the typed answer has reached any screen yet
    for (const received of [
      await receivedBy(host, answers.host),
      await receivedBy(phones.Kasia, answers.Kasia),
      await receivedBy(phones.Ola, answers.Ola),
    ]) {
      [card.title, card.artist, typedTitle, typedArtist].forEach((secret) => expect(received).not.toContain(secret));
    }
    await active.getByTestId('lock-in').click();

    await expect(host.getByTestId('reveal-answer-text')).toHaveText(`„${typedTitle}” · „${typedArtist}”`);
    await expect(host.getByTestId('reveal-token-won')).toBeVisible();
    // The app accepted it: nothing is left for the host to decide
    await expect(host.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'given');
    await expect(host.getByTestId('verdict-give')).toHaveCount(0);
    await expect(host.getByTestId('verdict-no')).toHaveCount(0);
    await expect(active.getByTestId('phone-answer')).toHaveAttribute('data-correct', 'true');
    await expect(active.getByTestId('phone-token-won')).toBeVisible();
    await expect(active.getByTestId('tokens-value')).toHaveText('3 / 5');
    await expect(other.getByTestId('phone-answer')).toHaveCount(0);
    await expect(other.getByRole('img', { name: '2 z 5 żetonów' })).toBeVisible();

    // The next turn shows the tokens on the TV: the player who won keeps the token
    await host.getByTestId('next-turn').click();
    await expect(
      host
        .getByTestId('tv-player')
        .filter({ hasText: name })
        .getByRole('img', { name: /żetonów/ }),
    ).toHaveAccessibleName('3 z 5 żetonów');
  },
);

test(
  'the phone keeps the fields and "Zatwierdź" in reach at 320 px',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await startGame(host);
    const { active } = await activePhones(host, phones);
    await active.setViewportSize({ width: 320, height: 504 });

    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();
    await active.getByTestId('answer-title').fill('abc');

    expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await expect(active.getByTestId('answer-title')).toBeInViewport();
    await expect(active.getByTestId('lock-in')).toBeInViewport();

    // Back on the gap: "Pomiń" and "Zatwierdź" are in reach, also while the skip question is open
    await active.getByTestId('sheet-back').click();
    await expect(active.getByTestId('skip')).toBeInViewport();
    await expect(active.getByTestId('gap-confirm')).toBeInViewport();
    await active.getByTestId('skip').click();
    await expect(active.getByTestId('spend-ask')).toBeInViewport();
    await expect(active.getByTestId('skip')).toBeInViewport();
    await expect(active.getByTestId('gap-confirm')).toBeInViewport();
  },
);

test(
  'an answer said out loud waits for the host: "+1 żeton" gives the token, "Cofnij ruch" takes it back, "Nie" gives none',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    // "Tytuł na telefonie" decides the tab the sheet opens on
    expect((await page.request.post('/api/host/game/settings', { data: { answerMode: 'voice' } })).status()).toBe(204);
    await startGame(host);
    const { active } = await activePhones(host, phones);

    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();
    await expect(active.getByRole('radio', { name: 'Powiem na głos' })).toBeChecked();
    await expect(active.getByTestId('voice-screen')).toBeVisible();
    await expect(active.getByTestId('title-sheet').getByTestId('title-clock')).toBeVisible();
    await expect(active.getByTestId('answer-title')).toHaveCount(0);
    // Back to typing and to the microphone again
    await active.getByRole('radio', { name: 'Wpiszę' }).click();
    await expect(active.getByTestId('answer-title')).toBeVisible();
    await active.getByRole('radio', { name: 'Powiem na głos' }).click();
    await active.getByTestId('lock-in').click();

    await expect(host.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'pending');
    await expect(host.getByTestId('reveal-answer')).toHaveAttribute('data-mode', 'voice');
    await expect(active.getByTestId('phone-answer')).toHaveAttribute('data-verdict', 'pending');
    await expect(active.getByTestId('tokens-value')).toHaveText('2 / 5');

    await host.getByTestId('verdict-give').click();
    await expect(host.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'given');
    await expect(host.getByTestId('verdict-give')).toHaveCount(0);
    await expect(active.getByTestId('tokens-value')).toHaveText('3 / 5');

    // The verdict is a move of its own: "Cofnij ruch" opens it again
    await host.getByTestId('undo').click();
    await host.getByTestId('confirm-yes').click();
    await expect(host.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'pending');
    await expect(active.getByTestId('tokens-value')).toHaveText('2 / 5');

    await host.getByTestId('verdict-no').click();
    await expect(host.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'none');
    await expect(active.getByTestId('tokens-value')).toHaveText('2 / 5');
  },
);
