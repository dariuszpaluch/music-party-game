import { expect, test } from './support';
import { playRightTurn, playTurn, setUpTable } from './table';

test(
  'the round in which a player reaches the target is the last one, then the end screen with a shared first place',
  { tag: '@flow' },
  async ({ page, party }) => {
    // Nine turns: more than the 60 s of the iOS project on a slow runner
    test.slow();
    const { host, phones } = await setUpTable(party, page, true);
    const saved = host.waitForResponse((res) => res.url().endsWith('/api/host/game/target'));
    await host.getByTestId('target').fill('5');
    await saved;
    await expect(host.getByTestId('target-value')).toHaveText('5');
    await host.getByTestId('start-game').click();
    await expect(phones.Kasia.getByTestId('cards-value')).toContainText('1 / 5');

    // Three rounds of two right gaps: everybody has 4 cards and nobody is at the target yet
    for (let turn = 0; turn < 6; turn += 1) await playRightTurn(host, phones);
    await expect(host.getByTestId('round')).toHaveText('Runda 4');
    await expect(host.getByTestId('last-round')).toBeHidden();

    // The first player of round 4 reaches 5 cards: the round goes on for the other player
    const first = await playRightTurn(host, phones, false);
    await expect(host.getByTestId('last-round')).toHaveText('Ostatnia runda');
    await expect(phones[first].getByTestId('phone-last-round')).toHaveText('Ostatnia runda');
    await expect(host.getByTestId('next-turn')).not.toContainText('Pokaż wyniki');
    await host.getByTestId('next-turn').click();
    await expect(host.getByTestId('host-game')).toBeVisible();
    await expect(host.getByTestId('last-round')).toBeVisible();

    // The other player gets the last turn; "Next" now shows the results
    await playRightTurn(host, phones, false);
    await expect(host.getByTestId('next-turn')).toContainText('Pokaż wyniki');
    await host.getByTestId('next-turn').click();

    // Same cards (5) and same tokens (2): shared first place
    await expect(host.getByTestId('host-end')).toBeVisible();
    await expect(host.getByTestId('end-winner')).toContainText('Wygrywają');
    await expect(host.getByTestId('end-row')).toHaveCount(2);
    expect(
      await host.getByTestId('end-row').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-place'))),
    ).toEqual(['1', '1']);
    for (const phone of Object.values(phones)) {
      await expect(phone.getByTestId('phone-end')).toBeVisible();
      await expect(phone.getByTestId('phone-end-place')).toHaveText('1. miejsce');
    }

    // Play again: back to the lobby with both players and the target
    await host.getByTestId('play-again').click();
    await host.getByTestId('confirm-yes').click();
    await expect(host.getByTestId('player-count')).toContainText('2 gracze');
    await expect(host.getByTestId('target-value')).toHaveText('5');
    for (const phone of Object.values(phones)) await expect(phone.getByTestId('phone-lobby')).toBeVisible();
    await host.getByTestId('start-game').click();
    await expect(host.getByTestId('host-game')).toBeVisible();
    await expect(phones.Kasia.getByTestId('cards-value')).toContainText('1 / 5');
  },
);

test('an empty deck ends the game at "Next"', { tag: '@flow' }, async ({ page, party }) => {
  const { host, phones } = await setUpTable(party, page);
  await host.getByTestId('start-game').click();

  // The 4-card deck: 2 starting cards, 2 turns
  await playTurn(host, phones);
  const name = (await host.getByTestId('active-player').textContent()) ?? '';
  await phones[name].getByTestId('gap-0').click();
  await phones[name].getByTestId('lock-in').click();
  await phones[name].getByTestId('lock-in-yes').click();
  await expect(host.getByTestId('reveal')).toBeVisible();
  await host.getByTestId('next-turn').click();

  await expect(host.getByTestId('host-end')).toBeVisible();
  await expect(host.getByTestId('end-row')).toHaveCount(2);
  await expect(host.getByTestId('end-winner-names')).not.toBeEmpty();
  for (const phone of Object.values(phones)) await expect(phone.getByTestId('phone-end')).toBeVisible();
});
