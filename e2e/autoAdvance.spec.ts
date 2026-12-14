import { expect, knowTitle, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

test(
  'the next turn starts by itself after the reveal; "Zatrzymaj" stops it, and it waits for the host verdict',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await startGame(host);
    let { active } = await activePhones(host, phones);

    // A lock-in with no answer waits for the host: no countdown yet
    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();
    await knowTitle(active);
    await active.getByTestId('lock-in').click();
    await expect(host.getByTestId('reveal')).toBeVisible();
    await expect(host.getByTestId('verdict-no')).toBeVisible();
    await expect(host.getByTestId('next-countdown')).toHaveCount(0);

    // After the verdict the button counts down
    await host.getByTestId('verdict-no').click();
    await expect(host.getByTestId('next-countdown')).toHaveText(/^za \d+ s$/);
    // The button fills from the left while it counts (the `--fill` of NextButton)
    await expect(host.getByTestId('next-turn')).toHaveAttribute('style', /--fill/);

    // "Zatrzymaj": the countdown goes, the button stays
    await host.getByTestId('auto-next-stop').click();
    await expect(host.getByTestId('next-countdown')).toHaveCount(0);
    await expect(host.getByTestId('auto-next-stop')).toHaveCount(0);
    await expect(host.getByTestId('next-turn')).toBeEnabled();
    await host.getByTestId('next-turn').click();
    await expect(host.getByTestId('reveal')).toBeHidden();

    // The next reveal counts down again (a new turn is not stopped) and the end of the time starts the turn after it
    ({ active } = await activePhones(host, phones));
    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();
    await knowTitle(active);
    await active.getByTestId('lock-in').click();
    await host.getByTestId('verdict-no').click();
    await expect(host.getByTestId('next-countdown')).toBeVisible();
    await party.endClock();
    await expect(host.getByTestId('reveal')).toBeHidden();
    await expect(host.getByTestId('host-game')).toHaveAttribute('data-step', 'guessing');
  },
);
