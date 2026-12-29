import type { Page } from '@playwright/test';

import { giveAnswer as giveAnswerOnPhone, PARTY_SEED } from './partyTable';
import {
  expect,
  expectTokens,
  expectWholeRing,
  knowTitle,
  myTimelineYears,
  OPEN_STEAL_MS,
  startGame,
  test,
  askStep,
  answerStep,
} from './support';
import { activePhones, setUpTable, startThree } from './table';

test.use({ stealMs: OPEN_STEAL_MS });

const giveAnswer = async (active: Page, position: number): Promise<void> => {
  await active.getByTestId(`position-${position}`).click();
  await active.getByTestId('confirm-selection').click();
  await knowTitle(active);
  await giveAnswerOnPhone(active);
};

test(
  'the active player is wrong: another phone steals the right position and the card flies to it',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const table = await startThree(page, party);
    test.skip(table.same, 'both positions are right when the years are equal');
    const shortPhone = { width: 320, height: 520 };
    await table.thief.setViewportSize(shortPhone);

    await giveAnswer(table.active, table.wrong);

    await expect(table.tv.getByTestId('steal-countdown')).toContainText('Kradnę!');
    await expect(table.tv.getByTestId('steal-countdown').getByRole('timer')).toHaveAccessibleName(/^\d+ s$/);
    await expect(table.active.getByTestId('steal-others')).toBeVisible();
    await expect(table.thief.getByTestId('steal-button')).toBeEnabled();
    await expect(table.tv.getByTestId('reveal')).toBeHidden();
    await expectWholeRing(table.thief.getByTestId('steal-now-playing').locator('img'));
    await expect(table.thief.getByTestId('steal-button')).toHaveAccessibleName(/^Kradnę za 1 żeton, zostało \d+ s$/);
    const offer = await table.thief.getByTestId('steal-button').boundingBox();
    expect(offer).not.toBeNull();
    expect(offer!.y + offer!.height).toBeLessThanOrEqual(shortPhone.height);
    const pass = await table.thief.getByTestId('steal-pass').boundingBox();
    expect(pass).not.toBeNull();
    expect(pass!.y).toBeGreaterThan(offer!.y + offer!.height);
    expect(pass!.y + pass!.height).toBeLessThanOrEqual(shortPhone.height);

    await table.thief.getByTestId('steal-button').click();
    await expect(table.tv.getByTestId('thief-countdown')).toContainText('Czas stoi…');
    await expect(table.tv.getByTestId('thief-countdown').getByRole('timer')).toHaveAccessibleName(/^\d+ s$/);
    await expect(table.tv.getByTestId('steal-stands')).toHaveText(/^zegar kradzieży stoi · zostało \d+ s$/);
    await expect(table.tv.getByTestId('steal-position')).toHaveCount(0);
    await expect(
      table.tv.getByTestId('tv-player').filter({ hasText: table.thiefName }).getByTestId('tv-steal-tag'),
    ).toHaveText('kradnie · wybiera miejsce…');
    await expect(table.tv.getByTestId('steal-countdown')).toBeHidden();
    await expect(table.other.getByTestId('steal-thief')).toContainText(`${table.thiefName} kradnie`);
    await expect(table.other.getByTestId('steal-button')).toHaveCount(0);
    await expectWholeRing(table.other.getByTestId('steal-thief').locator('img').first());
    await expect(table.thief.getByTestId('steal-ring')).toBeVisible();
    await expect(table.thief.getByTestId('steal-ring')).toContainText('Wybierz miejsce');
    await expect(table.thief.getByTestId('steal-position-confirmed')).toBeVisible();
    await expect(table.thief.getByTestId('steal-confirm')).toBeDisabled();
    await table.thief.getByTestId(`steal-position-${table.right}`).click();
    await expect(table.thief.getByTestId(`steal-position-${table.right}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(table.tv.getByTestId('steal-position')).toHaveAttribute('data-state', 'selection');
    await expect(table.thief.getByTestId('steal-done')).toBeHidden();
    const box = await table.thief.getByTestId('steal-confirm').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(shortPhone.height);
    await table.thief.getByTestId('steal-confirm').click();

    await expectTokens(table.thief, 1);
    const steal = table.tv.getByTestId('steal-position');
    await expect(steal).toHaveAttribute('data-state', 'confirmed');
    await expect(table.tv.getByTestId('mystery-card')).toBeVisible();
    await expect(table.tv.getByTestId('reveal')).toHaveCount(0);

    await party.endStealWindow();
    await expect(table.tv.getByTestId('reveal')).toBeVisible();
    await expect(steal).toHaveAttribute('data-state', 'won');
    await expect(steal).toContainText(table.thiefName);
    await expect(steal).toContainText('+1 karta');
    await expect(table.tv.getByTestId('mystery-card')).toHaveAttribute('data-state', 'missed');
    await expect(table.thief.getByTestId('phone-steal-result')).toHaveAttribute('data-won', 'true');
    await expect(table.thief.getByRole('img', { name: 'UKRADZIONE!' })).toBeVisible();
    expect(await myTimelineYears(table.thief)).toHaveLength(2);
    await expect(table.other.getByTestId('phone-steal-result')).toContainText(table.thiefName);
  },
);

test(
  'a thief who selects nothing in time loses the token and the reveal comes at once',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const table = await startThree(page, party);
    await giveAnswer(table.active, table.wrong);

    await table.thief.getByTestId('steal-button').click();
    await expect(table.tv.getByTestId('thief-countdown')).toBeVisible();
    await party.endClock();

    await expect(table.tv.getByTestId('reveal')).toBeVisible();
    await expect(table.thief.getByTestId('steal-confirm')).toHaveCount(0);
    await expectTokens(table.thief, 1);
    await expect(table.tv.getByTestId('thief-countdown')).toBeHidden();
    await expect(table.tv.getByTestId('steal-position')).toHaveCount(0);
    await expect(table.tv.getByTestId('tv-failed-steal-tag')).toHaveText('czas minął');
  },
);

test(
  'the last tapped Position of a thief counts when the time runs out',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const table = await startThree(page, party);
    await giveAnswer(table.active, table.wrong);

    await table.thief.getByTestId('steal-button').click();
    await table.thief.getByTestId(`steal-position-${table.right}`).click();
    const steal = table.tv.getByTestId('steal-position');
    await expect(steal).toHaveAttribute('data-state', 'selection');
    await party.endClock();

    await expect(steal).toHaveAttribute('data-state', 'confirmed');
    await expect(table.thief.getByTestId('steal-done')).toBeVisible();
    await expect(table.tv.getByTestId('reveal')).toHaveCount(0);

    await party.endStealWindow();
    await expect(steal).toHaveAttribute('data-state', 'won');
    await expectTokens(table.thief, 1);
    expect(await myTimelineYears(table.thief)).toHaveLength(2);
  },
);

test(
  'NIE to "Znasz tytuł i wykonawcę?" opens the steal window at once, with no answer and no token',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const table = await startThree(page, party);
    await table.active.getByTestId(`position-${table.wrong}`).click();
    await table.active.getByTestId('confirm-selection').click();
    await askStep(table.active).getByTestId('ask-no').click();

    await expect(table.tv.getByTestId('steal-countdown')).toBeVisible();
    await expect(table.tv.getByTestId('turn-state')).toHaveText(`${table.name} nie zna tytułu`);
    await expect(answerStep(table.active)).toHaveCount(0);
    await expect(table.thief.getByTestId('steal-button')).toBeVisible();
    await expectTokens(table.active, 2);

    await party.endStealWindow();
    await expect(table.tv.getByTestId('reveal')).toBeVisible();
    await expect(table.tv.getByTestId('reveal-answer-text')).toHaveText('bez odpowiedzi');
    await expect(table.tv.getByTestId('verdict-give')).toHaveCount(0);
    await expectTokens(table.active, 2);

    await table.tv.getByTestId('verdict-accept').click();
    await expectTokens(table.active, 3);
    await expect(table.tv.getByTestId('verdict-accept')).toHaveCount(0);
  },
);

test(
  '"Nie kradnę" is final, dims the player on the TV, and the last pass reveals before the window time',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const table = await startThree(page, party);
    await table.active.getByTestId(`position-${table.wrong}`).click();
    await table.active.getByTestId('confirm-selection').click();
    await askStep(table.active).getByTestId('ask-no').click();
    await expect(table.thief.getByTestId('steal-button')).toBeVisible();

    const row = (name: string) => table.tv.getByTestId('tv-player').filter({ hasText: name });
    await table.thief.getByTestId('steal-pass').click();
    await expect(table.thief.getByTestId('steal-passed')).toContainText('Czekamy na odsłonę');
    await expect(table.thief.getByTestId('steal-passed')).toContainText('Nie kradniesz w tej turze.');
    await expect(table.thief.getByTestId('steal-button')).toHaveCount(0);
    await expect(table.thief.getByTestId('steal-pass')).toHaveCount(0);
    await expect(row(table.thiefName)).toHaveAttribute('data-passed', 'true');
    await expect(row(table.otherName)).toHaveAttribute('data-passed', 'false');
    await expect(table.other.getByTestId('steal-button')).toBeVisible();
    await expect(table.tv.getByTestId('reveal')).toBeHidden();

    await table.other.getByTestId('steal-pass').click();
    await expect(table.tv.getByTestId('reveal')).toBeVisible();
    await expectTokens(table.thief, 2);
    await expectTokens(table.other, 2);
  },
);

test.describe('at a table with a Phoneless player', () => {
  test.use({ seed: PARTY_SEED });

  test(
    "the TV shows each tap of the thief in the Thief's place, a reload of the phone keeps the Selection, and the window goes on after the confirmation",
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const { tv, phones } = await setUpTable(party, page, true);
      await tv.getByTestId('quick-add-name').fill('Babcia');
      await tv.getByTestId('quick-add').click();
      await expect(tv.getByTestId('player-chip').filter({ hasText: 'Babcia' })).toBeVisible();
      await startGame(tv);
      const { name, active, other: thief, otherName: thiefName } = await activePhones(tv, phones);

      const card = (await (await page.request.get('/__e2e/turn-card')).json()) as { year: number };
      const [startYear] = await myTimelineYears(active);
      await giveAnswer(active, card.year >= Number(startYear) ? 1 : 0);
      await party.endStealWindow();
      await expect(tv.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
      await tv.getByTestId('next-turn').click();

      for (const player of [1, 2]) {
        await test.step(`the turn of the other player ${player} runs out`, async () => {
          await expect(tv.getByTestId('reveal')).toBeHidden();
          await party.endClock();
          await expect(tv.getByTestId('reveal')).toHaveAttribute('data-outcome', 'timeout');
          await tv.getByTestId('next-turn').click();
        });
      }

      await expect(tv.getByTestId('active-player')).toHaveText(name);
      await giveAnswer(active, 1);
      await thief.getByTestId('steal-button').click();
      const places = tv.locator(
        '[data-testid="tv-card"], [data-testid="mystery-card"], [data-testid="steal-position"]',
      );
      const place = tv.getByTestId('steal-position');
      await expect(tv.getByTestId('thief-countdown')).toContainText('Czas stoi…');
      await expect(places).toHaveCount(3);

      await thief.getByTestId('steal-position-0').click();
      await expect(places.nth(0)).toHaveAttribute('data-state', 'selection');
      await expect(place).toHaveText(`${thiefName}kradnie`);

      await thief.getByTestId('steal-position-2').click();
      await expect(places.nth(3)).toHaveAttribute('data-testid', 'steal-position');
      await expect(place).toHaveCount(1);
      await expect(place).toHaveAttribute('data-state', 'selection');

      await thief.reload();
      await expect(thief.getByTestId('steal-position-2')).toHaveAttribute('aria-pressed', 'true');
      await thief.getByTestId('steal-confirm').click();
      await expect(place).toHaveAttribute('data-state', 'confirmed');
      await expect(places.nth(3)).toHaveAttribute('data-testid', 'steal-position');
      await expect(tv.getByTestId('steal-countdown')).toContainText(`${thiefName} kradnie`);
      await expectTokens(thief, 1);
    },
  );
});
