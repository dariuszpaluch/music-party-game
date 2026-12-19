import { expect, knowTitle, startGame, test, askStep, answerStep } from './support';
import { activePhones, setUpTable } from './table';

test(
  '"Cofnij ruch" takes back the Answer and then "Next", on the TV and on both phones',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await startGame(host);
    const first = await activePhones(host, phones);
    await expect(host.getByTestId('undo')).toBeDisabled();

    await first.active.getByTestId('position-0').click();
    await first.active.getByTestId('confirm-selection').click();
    await knowTitle(first.active);
    await first.active.getByTestId('give-answer').click();
    await expect(host.getByTestId('reveal')).toBeVisible();
    await expect(host.getByTestId('undo')).toBeEnabled();

    await host.getByTestId('undo').click();
    await expect(host.getByTestId('confirm-dialog')).toContainText(`Cofnąć: odpowiedź (${first.name})?`);
    await host.getByTestId('confirm-no').click();
    await expect(host.getByTestId('confirm-dialog')).toBeHidden();
    await expect(host.getByTestId('reveal')).toBeVisible();

    await host.getByTestId('undo').click();
    await host.getByTestId('confirm-yes').click();

    await expect(host.getByTestId('mystery-card')).toBeVisible();
    await expect(host.getByTestId('answer-step-countdown')).toContainText('Wpisuje tytuł…');
    await expect(answerStep(first.active)).toBeVisible();
    await expect(host.getByTestId('tv-card-count')).toHaveText(['1', '1']);
    await expect(first.other.getByTestId('their-turn')).toContainText(`Teraz gra ${first.name}`);
    await host.getByTestId('undo').click();
    await expect(host.getByTestId('confirm-dialog')).toContainText(`Cofnąć: „TAK, znam tytuł” (${first.name})?`);
    await host.getByTestId('confirm-no').click();

    await first.active.getByTestId('give-answer').click();
    await expect(host.getByTestId('reveal')).toBeVisible();
    const title = await host.getByTestId('reveal-title').textContent();
    await host.getByTestId('next-turn').click();
    await expect(host.getByTestId('active-player')).toHaveText(first.otherName);

    await host.getByTestId('undo').click();
    await expect(host.getByTestId('confirm-dialog')).toContainText('Cofnąć: przejście do następnego?');
    await host.getByTestId('confirm-yes').click();

    await expect(host.getByTestId('reveal-title')).toHaveText(title ?? '');
    await expect(host.getByTestId('next-turn')).toContainText(`Następny: ${first.otherName}`);
    await expect(first.other.getByTestId('their-turn')).toBeHidden();
    await expect(first.other.getByTestId('phone-result')).toContainText(first.name);

    await host.getByTestId('undo').click();
    await host.getByTestId('confirm-yes').click();
    await expect(host.getByTestId('mystery-card')).toBeVisible();
    await host.getByTestId('undo').click();
    await host.getByTestId('confirm-yes').click();
    await expect(askStep(first.active)).toBeVisible();
    await expect(host.getByTestId('undo')).toBeDisabled();
  },
);
