import { giveAnswer } from './partyTable';
import { expect, knowTitle, OPEN_STEAL_MS, test } from './support';
import { startThree } from './table';

test.use({ stealMs: OPEN_STEAL_MS });

test.describe('with motion', () => {
  test.use({ motion: true });

  test('a right position plays the hit show, and "Dalej" opens the summary with the count-up', async ({
    page,
    party,
  }) => {
    const table = await startThree(page, party);
    await table.active.getByTestId(`position-${table.right}`).click();
    await table.active.getByTestId('confirm-selection').click();
    await knowTitle(table.active);
    await giveAnswer(table.active);
    await party.endStealWindow();

    const show = table.host.getByTestId('reveal-animation');
    await expect(show).toHaveAttribute('data-kind', 'hit');
    await expect(table.host.getByRole('img', { name: 'TRAFIONE!' })).toBeVisible();
    await expect(table.host.getByRole('img', { name: 'PUDŁO' })).toHaveCount(0);
    await expect(table.host.getByTestId('reveal')).toHaveCount(0);

    await table.host.getByTestId('reveal-skip').click();
    await expect(show).toHaveCount(0);
    await expect(table.host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
    await expect(table.host.getByTestId('tv-card-gain')).toHaveCount(1);
    await expect(table.host.getByTestId('tv-card-gain')).toBeVisible();
  });

  test('a wrong position plays the miss show with the PUDŁO sign', async ({ page, party }) => {
    const table = await startThree(page, party);
    test.skip(table.same, 'both positions are right when the years are equal');
    await table.active.getByTestId(`position-${table.wrong}`).click();
    await table.active.getByTestId('confirm-selection').click();
    await knowTitle(table.active);
    await giveAnswer(table.active);
    await party.endStealWindow();

    await expect(table.host.getByTestId('reveal-animation')).toHaveAttribute('data-kind', 'miss');
    await expect(table.host.getByRole('img', { name: 'PUDŁO' })).toBeVisible();
    await expect(table.host.getByRole('img', { name: 'KRADZIEŻ!' })).toHaveCount(0);
    await expect(table.active.getByTestId('result-lead')).toContainText(/^Dobre miejsce: .+\. Karta odpada\.$/);
    await table.host.getByTestId('reveal-skip').click();
    await expect(table.host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'wrong');
  });

  test('a won steal plays the steal show: the card flies to the thief', async ({ page, party }) => {
    const table = await startThree(page, party);
    test.skip(table.same, 'both positions are right when the years are equal');
    await table.active.getByTestId(`position-${table.wrong}`).click();
    await table.active.getByTestId('confirm-selection').click();
    await knowTitle(table.active);
    await giveAnswer(table.active);
    await table.stealer.getByTestId('steal-button').click();
    await table.stealer.getByTestId(`steal-position-${table.right}`).click();
    await table.stealer.getByTestId('steal-confirm').click();

    await expect(table.host.getByTestId('reveal-animation')).toHaveAttribute('data-kind', 'stolen');
    await expect(table.host.getByRole('img', { name: 'PUDŁO' })).toBeVisible();
    await expect(table.host.getByRole('img', { name: 'KRADZIEŻ!' })).toBeVisible();
    await expect(table.host.getByTestId('reveal-animation-steal')).toContainText(table.stealerName);
    await expect(table.host.getByTestId('reveal-animation-steal').getByRole('img', { name: 'KRADNIE!' })).toBeVisible();
    await expect(table.host.getByTestId('reveal-animation-steal')).toContainText('+1 karta');
    await table.host.getByTestId('reveal-skip').click();
    await expect(table.host.getByTestId('reveal-steal')).toHaveAttribute('data-stolen-by', /.+/);
  });

  test('a reload on the reveal does not play the show again', async ({ page, party }) => {
    const table = await startThree(page, party);
    await table.active.getByTestId(`position-${table.right}`).click();
    await table.active.getByTestId('confirm-selection').click();
    await knowTitle(table.active);
    await giveAnswer(table.active);
    await party.endStealWindow();
    await expect(table.host.getByTestId('reveal-animation')).toBeVisible();

    await table.host.reload();
    await expect(table.host.getByTestId('reveal')).toBeVisible();
    await expect(table.host.getByTestId('reveal-animation')).toHaveCount(0);
  });
});

test.describe('with reduced motion', () => {
  test.use({ stillShow: true });

  test('the TV shows the sign lit and still, then the turn summary', async ({ page, party }) => {
    const table = await startThree(page, party);
    await table.active.getByTestId(`position-${table.right}`).click();
    await table.active.getByTestId('confirm-selection').click();
    await knowTitle(table.active);
    await giveAnswer(table.active);
    await party.endStealWindow();

    const show = table.host.getByTestId('reveal-animation');
    await expect(show).toHaveAttribute('data-kind', 'hit');
    await expect(table.host.getByRole('img', { name: 'TRAFIONE!' })).toBeVisible();
    await expect(show.locator('i')).toHaveCount(0);
    await table.host.getByTestId('reveal-skip').click();
    await expect(show).toHaveCount(0);
    await expect(table.host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
    await expect(table.host.getByTestId('tv-card-gain')).toBeHidden();
  });
});
