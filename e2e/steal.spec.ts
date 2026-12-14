import type { Page } from '@playwright/test';

import { lockIn as lockInPhone } from './partyTable';
import {
  expect,
  expectTokens,
  expectWholeRing,
  knowTitle,
  myTimelineYears,
  OPEN_STEAL_MS,
  test,
  titleAsk,
} from './support';
import { startThree } from './table';

test.use({ stealMs: OPEN_STEAL_MS });

/**
 * The active phone locks in a gap.
 * @param active - The active player's phone.
 * @param gap - The gap.
 */
const lockIn = async (active: Page, gap: number): Promise<void> => {
  await active.getByTestId(`gap-${gap}`).click();
  await active.getByTestId('gap-confirm').click();
  await knowTitle(active);
  await lockInPhone(active);
};

test(
  'the active player is wrong: another phone steals the right gap and the card flies to it',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const table = await startThree(page, party);
    test.skip(table.same, 'both gaps are right when the years are equal');
    // A short phone: "Zatwierdź" of the sheet must stay on screen after the gap tap
    const small = { width: 320, height: 520 };
    await table.stealer.setViewportSize(small);

    await lockIn(table.active, table.wrong);

    // The window: countdown and steal button, the active phone only waits
    await expect(table.host.getByTestId('steal-countdown')).toBeVisible();
    await expect(table.host.getByTestId('steal-countdown').getByRole('timer')).toHaveAccessibleName(/^\d+ s$/);
    await expect(table.active.getByTestId('steal-others')).toBeVisible();
    await expect(table.stealer.getByTestId('steal-button')).toBeEnabled();
    await expect(table.host.getByTestId('reveal')).toBeHidden();
    await expectWholeRing(table.stealer.getByTestId('steal-now-playing').locator('img'));
    await expect(table.stealer.getByTestId('steal-button')).toHaveAccessibleName(/^Kradnę za 1 żeton, zostało \d+ s$/);
    // The offer fits the short phone: "Kradnę!" stays on screen
    const offer = await table.stealer.getByTestId('steal-button').boundingBox();
    expect(offer).not.toBeNull();
    expect(offer!.y + offer!.height).toBeLessThanOrEqual(small.height);
    // "Nie kradnę" under it fits too
    const pass = await table.stealer.getByTestId('steal-pass').boundingBox();
    expect(pass).not.toBeNull();
    expect(pass!.y).toBeGreaterThan(offer!.y + offer!.height);
    expect(pass!.y + pass!.height).toBeLessThanOrEqual(small.height);

    await table.stealer.getByTestId('steal-button').click();
    // "Kradnę!" stops the clock: the TV says who steals, the other phone waits with a disabled button
    await expect(table.host.getByTestId('thief-countdown')).toContainText('Czas stoi…');
    await expect(table.host.getByTestId('steal-stands')).toContainText('zegar kradzieży stoi');
    await expect(
      table.host.getByTestId('tv-player').filter({ hasText: table.stealerName }).getByTestId('tv-steal-tag'),
    ).toHaveText('kradnie · wybiera lukę…');
    await expect(table.host.getByTestId('steal-countdown')).toBeHidden();
    await expect(table.other.getByTestId('steal-challenger')).toContainText(`${table.stealerName} kradnie`);
    // The others see the thief on stage with no button: nobody else can steal in this window
    await expect(table.other.getByTestId('steal-button')).toHaveCount(0);
    await expectWholeRing(table.other.getByTestId('steal-challenger').locator('img').first());
    await expect(table.stealer.getByTestId('steal-ring')).toBeVisible();
    // The thief's own clock runs: the bar only says what to do, with no "time stands still" line
    await expect(table.stealer.getByTestId('steal-ring')).toContainText('Wybierz miejsce');
    // The gap the active player picked is taken; a tap on a free one selects it and "Zatwierdź miejsce" sends it
    await expect(table.stealer.getByTestId('steal-gap-locked')).toBeVisible();
    await expect(table.stealer.getByTestId('steal-confirm')).toBeDisabled();
    await table.stealer.getByTestId(`steal-gap-${table.right}`).click();
    await expect(table.stealer.getByTestId(`steal-gap-${table.right}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(table.stealer.getByTestId('steal-done')).toBeHidden();
    const box = await table.stealer.getByTestId('steal-confirm').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(small.height);
    await table.stealer.getByTestId('steal-confirm').click();

    await expect(table.stealer.getByTestId('steal-done')).toBeVisible();
    await expectTokens(table.stealer, 1);
    // The steal clock runs on; nobody else can steal in this window
    await expect(table.host.getByTestId('steal-countdown')).toBeVisible();
    await expect(table.host.getByTestId('thief-countdown')).toBeHidden();
    await expect(table.other.getByTestId('steal-button')).toHaveCount(0);
    await expect(table.host.getByTestId('steal-gap')).toContainText(table.stealerName);
    await expect(table.host.getByTestId('steal-gap')).toContainText('−1 żeton');
    await expect(table.host.getByTestId('tv-steal-tag')).toContainText('kradnie');

    // The reveal waits for the end of the window, then the card goes to the stealer
    await expect(table.host.getByTestId('reveal')).toBeHidden();
    await party.endStealWindow();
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

test('a thief who does not pick in time loses the token and the steal clock runs on', async ({ page, party }) => {
  const table = await startThree(page, party);
  await lockIn(table.active, table.wrong);

  await table.stealer.getByTestId('steal-button').click();
  await expect(table.host.getByTestId('thief-countdown')).toBeVisible();
  // A gap selected but not confirmed is not a steal when the time runs out
  await table.stealer.getByTestId(`steal-gap-${table.wrong === 0 ? 1 : 0}`).click();
  await expect(table.stealer.getByTestId('steal-confirm')).toBeEnabled();
  await party.endClock();

  await expect(table.stealer.getByTestId('steal-timeout')).toBeVisible();
  await expect(table.stealer.getByTestId('steal-confirm')).toHaveCount(0);
  await expectTokens(table.stealer, 1);
  await expect(table.host.getByTestId('thief-countdown')).toBeHidden();
  await expect(table.host.getByTestId('steal-countdown')).toBeVisible();
  await expect(table.other.getByTestId('steal-button')).toHaveCount(0);
  await party.endStealWindow();
  await expect(table.host.getByTestId('reveal')).toBeVisible();
  await expect(table.host.getByTestId('steal-gap')).toHaveCount(0);
});

test('NIE to "Znasz tytuł i wykonawcę?" opens the steal window at once, with no answer and no token', async ({
  page,
  party,
}) => {
  const table = await startThree(page, party);
  await table.active.getByTestId(`gap-${table.wrong}`).click();
  await table.active.getByTestId('gap-confirm').click();
  await titleAsk(table.active).getByTestId('ask-no').click();

  await expect(table.host.getByTestId('steal-countdown')).toBeVisible();
  await expect(table.host.getByTestId('turn-state')).toHaveText(`${table.name} nie zna tytułu`);
  await expect(table.active.getByTestId('title-sheet')).toHaveCount(0);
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
  await table.active.getByTestId(`gap-${table.wrong}`).click();
  await table.active.getByTestId('gap-confirm').click();
  await titleAsk(table.active).getByTestId('ask-no').click();
  await expect(table.stealer.getByTestId('steal-button')).toBeVisible();

  const row = (name: string) => table.host.getByTestId('tv-player').filter({ hasText: name });
  await table.stealer.getByTestId('steal-pass').click();
  // No way back: the passed phone waits for the reveal with no button, the TV dims its row
  await expect(table.stealer.getByTestId('steal-passed')).toContainText('Czekamy na odsłonę');
  await expect(table.stealer.getByTestId('steal-passed')).toContainText('Nie kradniesz w tej turze.');
  await expect(table.stealer.getByTestId('steal-button')).toHaveCount(0);
  await expect(table.stealer.getByTestId('steal-pass')).toHaveCount(0);
  await expect(row(table.stealerName)).toHaveAttribute('data-passed', 'true');
  await expect(row(table.otherName)).toHaveAttribute('data-passed', 'false');
  // The other phone still can steal, and the window (10 minutes in this test) still runs
  await expect(table.other.getByTestId('steal-button')).toBeVisible();
  await expect(table.host.getByTestId('reveal')).toBeHidden();

  await table.other.getByTestId('steal-pass').click();
  await expect(table.host.getByTestId('reveal')).toBeVisible();
  await expectTokens(table.stealer, 2);
  await expectTokens(table.other, 2);
});
