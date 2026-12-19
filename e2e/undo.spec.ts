import { expect, knowTitle, startGame, test, askStep, answerStep } from './support';
import { activePhones, setUpTable } from './table';

test(
  '"Cofnij ruch" takes back the Answer and then "Next", on the TV and on both phones',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page, true);
    await startGame(tv);
    const first = await activePhones(tv, phones);
    await expect(tv.getByTestId('undo')).toBeDisabled();

    await first.active.getByTestId('position-0').click();
    await first.active.getByTestId('confirm-selection').click();
    await knowTitle(first.active);
    await first.active.getByTestId('give-answer').click();
    await expect(tv.getByTestId('reveal')).toBeVisible();
    await expect(tv.getByTestId('undo')).toBeEnabled();

    await tv.getByTestId('undo').click();
    await expect(tv.getByTestId('confirm-dialog')).toContainText(`Cofnąć: odpowiedź (${first.name})?`);
    await tv.getByTestId('confirm-no').click();
    await expect(tv.getByTestId('confirm-dialog')).toBeHidden();
    await expect(tv.getByTestId('reveal')).toBeVisible();

    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();

    await expect(tv.getByTestId('mystery-card')).toBeVisible();
    await expect(tv.getByTestId('answer-step-countdown')).toContainText('Wpisuje tytuł…');
    await expect(answerStep(first.active)).toBeVisible();
    await expect(tv.getByTestId('tv-card-count')).toHaveText(['1', '1']);
    await expect(first.other.getByTestId('their-turn')).toContainText(`Teraz gra ${first.name}`);
    await tv.getByTestId('undo').click();
    await expect(tv.getByTestId('confirm-dialog')).toContainText(`Cofnąć: „TAK, znam tytuł” (${first.name})?`);
    await tv.getByTestId('confirm-no').click();

    await first.active.getByTestId('give-answer').click();
    await expect(tv.getByTestId('reveal')).toBeVisible();
    const title = await tv.getByTestId('reveal-title').textContent();
    await tv.getByTestId('next-turn').click();
    await expect(tv.getByTestId('active-player')).toHaveText(first.otherName);

    await tv.getByTestId('undo').click();
    await expect(tv.getByTestId('confirm-dialog')).toContainText('Cofnąć: przejście do następnego?');
    await tv.getByTestId('confirm-yes').click();

    await expect(tv.getByTestId('reveal-title')).toHaveText(title ?? '');
    await expect(tv.getByTestId('next-turn')).toContainText(`Następny: ${first.otherName}`);
    await expect(first.other.getByTestId('their-turn')).toBeHidden();
    await expect(first.other.getByTestId('phone-result')).toContainText(first.name);

    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();
    await expect(tv.getByTestId('mystery-card')).toBeVisible();
    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();
    await expect(askStep(first.active)).toBeVisible();
    await expect(tv.getByTestId('undo')).toBeDisabled();
  },
);
