import { expect, knowTitle, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

test(
  'the next turn starts by itself after the reveal; "Zatrzymaj" stops it, and it waits for the host verdict',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page, true);
    await startGame(tv);
    let { active } = await activePhones(tv, phones);

    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();
    await knowTitle(active);
    await active.getByTestId('give-answer').click();
    await expect(tv.getByTestId('reveal')).toBeVisible();
    await expect(tv.getByTestId('verdict-no')).toBeVisible();
    await expect(tv.getByTestId('next-countdown')).toHaveCount(0);

    await tv.getByTestId('verdict-no').click();
    await expect(tv.getByTestId('next-turn')).toHaveAccessibleName(/^Następny: .+ za \d+ s$/);
    await expect(tv.getByTestId('next-turn')).toHaveAttribute('style', /--fill/);

    await tv.getByTestId('auto-advance-stop').click();
    await expect(tv.getByTestId('next-countdown')).toHaveCount(0);
    await expect(tv.getByTestId('auto-advance-stop')).toHaveCount(0);
    await expect(tv.getByTestId('next-turn')).toBeEnabled();
    await tv.getByTestId('next-turn').click();
    await expect(tv.getByTestId('reveal')).toBeHidden();

    ({ active } = await activePhones(tv, phones));
    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();
    await knowTitle(active);
    await active.getByTestId('give-answer').click();
    await tv.getByTestId('verdict-no').click();
    await expect(tv.getByTestId('next-countdown')).toBeVisible();
    await party.endClock();
    await expect(tv.getByTestId('reveal')).toBeHidden();
    await expect(tv.getByTestId('tv-game')).toHaveAttribute('data-step', 'placing');
  },
);
