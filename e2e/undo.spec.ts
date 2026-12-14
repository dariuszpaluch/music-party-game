import { expect, knowTitle, startGame, test, titleAsk } from './support';
import { activePhones, setUpTable } from './table';

test(
  '"Cofnij ruch" takes back the lock-in and then "Next", on the TV and on both phones',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await startGame(host);
    const first = await activePhones(host, phones);
    // Nothing to undo before the first move
    await expect(host.getByTestId('undo')).toBeDisabled();

    await first.active.getByTestId('gap-0').click();
    await first.active.getByTestId('gap-confirm').click();
    await knowTitle(first.active);
    await first.active.getByTestId('lock-in').click();
    await expect(host.getByTestId('reveal')).toBeVisible();
    await expect(host.getByTestId('undo')).toBeEnabled();

    // The question names the move; "Nie" changes nothing
    await host.getByTestId('undo').click();
    await expect(host.getByTestId('confirm-dialog')).toContainText(`Cofnąć: zablokowanie luki (${first.name})?`);
    await host.getByTestId('confirm-no').click();
    await expect(host.getByTestId('confirm-dialog')).toBeHidden();
    await expect(host.getByTestId('reveal')).toBeVisible();

    await host.getByTestId('undo').click();
    await host.getByTestId('confirm-yes').click();

    // The turn is open again, in the title step: the song is hidden on the TV, the sheet is open on the phone
    await expect(host.getByTestId('mystery-card')).toBeVisible();
    await expect(host.getByTestId('title-countdown')).toContainText('Wpisuje tytuł…');
    await expect(first.active.getByTestId('title-sheet')).toBeVisible();
    await expect(host.getByTestId('tv-card-count')).toHaveText(['1', '1']);
    await expect(first.active.getByTestId('my-turn')).toBeVisible();
    await expect(first.other.getByTestId('their-turn')).toContainText(`Teraz gra ${first.name}`);
    // The move before the lock-in is TAK to "Znasz tytuł i wykonawcę?"
    await host.getByTestId('undo').click();
    await expect(host.getByTestId('confirm-dialog')).toContainText(`Cofnąć: „TAK, znam tytuł” (${first.name})?`);
    await host.getByTestId('confirm-no').click();

    // Lock in, reveal, "Next", then undo "Next": the same reveal is back
    await first.active.getByTestId('lock-in').click();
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

    // Several undos in a row: one more goes back to the open turn, the next one back to the question
    await host.getByTestId('undo').click();
    await host.getByTestId('confirm-yes').click();
    await expect(host.getByTestId('mystery-card')).toBeVisible();
    await host.getByTestId('undo').click();
    await host.getByTestId('confirm-yes').click();
    await expect(titleAsk(first.active)).toBeVisible();
    await expect(host.getByTestId('undo')).toBeDisabled();
  },
);
