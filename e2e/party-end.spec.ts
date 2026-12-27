import { positionsFor, giveAnswer, openParty, PARTY_SEED, prepare, TARGET, turnInfo } from './partyTable';
import { expect, expectTokens, meBar, OPEN_STEAL_MS, startGame, test } from './support';

test.use({ seed: PARTY_SEED, covers: true, stealMs: 0 });

test('a game from the lobby to the end screen, and "Zakończ grę"', { tag: '@phone-only' }, async ({ page, party }) => {
  const { tv, phones, order, checkHidden, waitFor, next, skipTurn } = await openParty(party, page);
  const [first, second, third] = order;
  const winner = phones[first];

  const rightTurn = async (): Promise<void> => {
    await waitFor(first);
    const card = await turnInfo(page);
    await prepare(winner, (await positionsFor(winner, card.year)).right[0], card);
    await checkHidden();
    await giveAnswer(winner);
    await expect(tv.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
    await expect(tv.getByTestId('known-answer-sign')).toBeVisible();
    await next(card);
  };

  await rightTurn();
  await expectTokens(winner, 3);
  await party.setStealMs(OPEN_STEAL_MS);
  const p2 = await waitFor(second);
  const card2 = await turnInfo(page);
  const positions2 = await positionsFor(p2, card2.year);
  expect(positions2.wrong.length).toBeGreaterThan(0);
  await prepare(p2, positions2.wrong[0]);
  await giveAnswer(p2);
  await winner.getByTestId('steal-button').click();
  await winner.getByTestId(`steal-position-${positions2.right[0]}`).click();
  await winner.getByTestId('steal-confirm').click();
  const steal = tv.getByTestId('steal-position');
  await expect(steal).toHaveAttribute('data-state', 'confirmed');
  await party.endStealWindow();
  await expect(steal).toHaveAttribute('data-state', 'won');
  await expect(steal).toContainText(first);
  await expect(meBar(winner)).toHaveAccessibleName(/Masz 3 karty /);
  await party.setStealMs(0);
  await next(card2);
  await waitFor(third);
  await skipTurn(await turnInfo(page));

  await rightTurn();
  await expect(meBar(winner)).toHaveAccessibleName(/Masz 4 karty /);
  await waitFor(second);
  await winner.getByTestId('trade').click();
  await winner.getByTestId('ask-yes').click();
  await expect(meBar(winner)).toHaveAccessibleName(/Masz 5 kart /);
  await expectTokens(winner, 0);
  await expect(tv.getByTestId('trade-notice')).toContainText(`${first} wymienia 3 żetony na kartę: `);
  await expect(tv.getByTestId('last-round')).toHaveText('Ostatnia runda');
  await checkHidden();
  await skipTurn(await turnInfo(page));

  await waitFor(third);
  await party.endClock();
  await expect(tv.getByTestId('next-turn')).toContainText('Pokaż wyniki');
  await tv.getByTestId('next-turn').click();

  await expect(tv.getByTestId('tv-end')).toBeVisible();
  await expect(tv.getByTestId('end-row')).toHaveCount(3);
  await expect(tv.getByTestId('end-runner')).toHaveCount(2);
  await expect(tv.getByTestId('end-winner-name')).toHaveText(first.toLocaleUpperCase('pl'));
  await expect(tv.locator('[data-testid="end-row"][data-place="1"]')).toContainText(first);
  await expect(tv.getByTestId('end-last-song')).toContainText('Ostatnia piosenka:');
  await expect(winner.getByTestId('phone-end-title')).toHaveText('Wygrywasz!');
  await expect(winner.getByTestId('phone-end-tag')).toHaveText('Złota płyta');

  for (const phone of Object.values(phones)) {
    await expect(phone.getByTestId('phone-end')).toBeVisible();
  }

  await tv.getByTestId('ranking-end-game').click();
  await tv.getByTestId('confirm-yes').click();
  await expect(tv.getByTestId('player-count')).toContainText('3 gracze');
  await expect(tv.getByTestId('target-summary')).toHaveText(`Gramy do ${TARGET} kart`);

  for (const phone of Object.values(phones)) {
    await expect(phone.getByTestId('phone-lobby')).toBeVisible();
  }

  await startGame(tv);
  await expect(tv.getByTestId('tv-game')).toBeVisible();
  await expect(tv.getByTestId('active-player')).not.toHaveText('');
  const playing = ((await tv.getByTestId('active-player').textContent()) ?? '').trim();

  for (const [name, phone] of Object.entries(phones)) {
    if (name !== playing) {
      await expect(meBar(phone)).toHaveAccessibleName(/Masz 1 kartę /);
    }
  }
});
