import type { Page } from '@playwright/test';

import { giveAnswer as giveAnswerOnPhone } from './partyTable';
import {
  expect,
  expectTokens,
  expectWholeRing,
  knowTitle,
  myTimelineYears,
  OPEN_STEAL_MS,
  test,
  askStep,
  answerStep,
} from './support';
import { startThree } from './table';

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
    await table.stealer.setViewportSize(shortPhone);

    await giveAnswer(table.active, table.wrong);

    await expect(table.host.getByTestId('steal-countdown')).toBeVisible();
    await expect(table.host.getByTestId('steal-countdown').getByRole('timer')).toHaveAccessibleName(/^\d+ s$/);
    await expect(table.active.getByTestId('steal-others')).toBeVisible();
    await expect(table.stealer.getByTestId('steal-button')).toBeEnabled();
    await expect(table.host.getByTestId('reveal')).toBeHidden();
    await expectWholeRing(table.stealer.getByTestId('steal-now-playing').locator('img'));
    await expect(table.stealer.getByTestId('steal-button')).toHaveAccessibleName(/^Kradnę za 1 żeton, zostało \d+ s$/);
    const offer = await table.stealer.getByTestId('steal-button').boundingBox();
    expect(offer).not.toBeNull();
    expect(offer!.y + offer!.height).toBeLessThanOrEqual(shortPhone.height);
    const pass = await table.stealer.getByTestId('steal-pass').boundingBox();
    expect(pass).not.toBeNull();
    expect(pass!.y).toBeGreaterThan(offer!.y + offer!.height);
    expect(pass!.y + pass!.height).toBeLessThanOrEqual(shortPhone.height);

    await table.stealer.getByTestId('steal-button').click();
    await expect(table.host.getByTestId('thief-countdown')).toContainText('Czas stoi…');
    await expect(table.host.getByTestId('steal-stands')).toContainText('zegar kradzieży stoi');
    await expect(
      table.host.getByTestId('tv-player').filter({ hasText: table.stealerName }).getByTestId('tv-steal-tag'),
    ).toHaveText('kradnie · wybiera miejsce…');
    await expect(table.host.getByTestId('steal-countdown')).toBeHidden();
    await expect(table.other.getByTestId('steal-challenger')).toContainText(`${table.stealerName} kradnie`);
    await expect(table.other.getByTestId('steal-button')).toHaveCount(0);
    await expectWholeRing(table.other.getByTestId('steal-challenger').locator('img').first());
    await expect(table.stealer.getByTestId('steal-ring')).toBeVisible();
    await expect(table.stealer.getByTestId('steal-ring')).toContainText('Wybierz miejsce');
    await expect(table.stealer.getByTestId('steal-position-confirmed')).toBeVisible();
    await expect(table.stealer.getByTestId('steal-confirm')).toBeDisabled();
    await table.stealer.getByTestId(`steal-position-${table.right}`).click();
    await expect(table.stealer.getByTestId(`steal-position-${table.right}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(table.stealer.getByTestId('steal-done')).toBeHidden();
    const box = await table.stealer.getByTestId('steal-confirm').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(shortPhone.height);
    await table.stealer.getByTestId('steal-confirm').click();

    await expectTokens(table.stealer, 1);
    await expect(table.host.getByTestId('reveal')).toBeVisible();
    await expect(table.host.getByTestId('reveal-steal-title')).toHaveText(table.stealerName);
    await expect(table.host.getByTestId('reveal-steal').getByRole('img', { name: 'KRADNIE!' })).toBeVisible();
    await expect(table.host.getByTestId('reveal-token-lost')).toContainText('−1 żeton');
    await expect(table.stealer.getByTestId('phone-steal-result')).toHaveAttribute('data-won', 'true');
    await expect(table.stealer.getByRole('img', { name: 'UKRADZIONE!' })).toBeVisible();
    expect(await myTimelineYears(table.stealer)).toHaveLength(2);
    await expect(table.other.getByTestId('phone-steal-result')).toContainText(table.stealerName);
  },
);

test('a thief who does not pick in time loses the token and the reveal comes at once', async ({ page, party }) => {
  const table = await startThree(page, party);
  await giveAnswer(table.active, table.wrong);

  await table.stealer.getByTestId('steal-button').click();
  await expect(table.host.getByTestId('thief-countdown')).toBeVisible();
  await table.stealer.getByTestId(`steal-position-${table.wrong === 0 ? 1 : 0}`).click();
  await expect(table.stealer.getByTestId('steal-confirm')).toBeEnabled();
  await party.endClock();

  await expect(table.host.getByTestId('reveal')).toBeVisible();
  await expect(table.stealer.getByTestId('steal-confirm')).toHaveCount(0);
  await expectTokens(table.stealer, 1);
  await expect(table.host.getByTestId('thief-countdown')).toBeHidden();
  await expect(table.host.getByTestId('steal-position')).toHaveCount(0);
});

test('NIE to "Znasz tytuł i wykonawcę?" opens the steal window at once, with no answer and no token', async ({
  page,
  party,
}) => {
  const table = await startThree(page, party);
  await table.active.getByTestId(`position-${table.wrong}`).click();
  await table.active.getByTestId('confirm-selection').click();
  await askStep(table.active).getByTestId('ask-no').click();

  await expect(table.host.getByTestId('steal-countdown')).toBeVisible();
  await expect(table.host.getByTestId('turn-state')).toHaveText(`${table.name} nie zna tytułu`);
  await expect(answerStep(table.active)).toHaveCount(0);
  await expect(table.stealer.getByTestId('steal-button')).toBeVisible();
  await expectTokens(table.active, 2);

  await party.endStealWindow();
  await expect(table.host.getByTestId('reveal')).toBeVisible();
  await expect(table.host.getByTestId('reveal-answer-text')).toHaveText('bez odpowiedzi');
  await expect(table.host.getByTestId('verdict-give')).toHaveCount(0);
  await expectTokens(table.active, 2);
});

test('"Nie kradnę" is final, dims the player on the TV, and the last pass reveals before the window time', async ({
  page,
  party,
}) => {
  const table = await startThree(page, party);
  await table.active.getByTestId(`position-${table.wrong}`).click();
  await table.active.getByTestId('confirm-selection').click();
  await askStep(table.active).getByTestId('ask-no').click();
  await expect(table.stealer.getByTestId('steal-button')).toBeVisible();

  const row = (name: string) => table.host.getByTestId('tv-player').filter({ hasText: name });
  await table.stealer.getByTestId('steal-pass').click();
  await expect(table.stealer.getByTestId('steal-passed')).toContainText('Czekamy na odsłonę');
  await expect(table.stealer.getByTestId('steal-passed')).toContainText('Nie kradniesz w tej turze.');
  await expect(table.stealer.getByTestId('steal-button')).toHaveCount(0);
  await expect(table.stealer.getByTestId('steal-pass')).toHaveCount(0);
  await expect(row(table.stealerName)).toHaveAttribute('data-passed', 'true');
  await expect(row(table.otherName)).toHaveAttribute('data-passed', 'false');
  await expect(table.other.getByTestId('steal-button')).toBeVisible();
  await expect(table.host.getByTestId('reveal')).toBeHidden();

  await table.other.getByTestId('steal-pass').click();
  await expect(table.host.getByTestId('reveal')).toBeVisible();
  await expectTokens(table.stealer, 2);
  await expectTokens(table.other, 2);
});
