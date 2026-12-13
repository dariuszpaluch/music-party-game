// The simulated party, part 3: a whole game from the lobby to the end screen and "Zagraj jeszcze raz". One player
// answers right twice, steals a card and trades for the 5th card; the host ends the turns of the other two. See
// `party.spec.ts` for the whole picture.

import { gapsFor, lockIn, openParty, PARTY_SEED, prepare, TARGET, turnInfo } from './partyTable';
import { dockOf, expect, OPEN_STEAL_MS, startGame, test } from './support';

test.use({ seed: PARTY_SEED, covers: true, stealMs: 0 });

test(
  'a game from the lobby to the end screen, and "Zagraj jeszcze raz"',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones, order, checkHidden, waitFor, next, skipTurn } = await openParty(party, page);
    const [first, second, third] = order;
    const winner = phones[first];

    /** The first player picks a right gap and types the right answer (a token); the host then presses "Następny". */
    const rightTurn = async (): Promise<void> => {
      await waitFor(first);
      const card = await turnInfo(page);
      await prepare(winner, (await gapsFor(winner, card.year)).right[0], card);
      await checkHidden();
      await lockIn(winner);
      await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
      await expect(host.getByTestId('reveal-token-won')).toBeVisible();
      await next(card);
    };

    // Round 1: the first player is right (3 tokens). The second player picks a wrong gap, the first one steals the
    // right gap and wins the card. The host ends the turn of the third player.
    await rightTurn();
    await expect(winner.getByRole('img', { name: '3 z 5 żetonów' })).toBeVisible();
    await party.setStealMs(OPEN_STEAL_MS);
    const p2 = await waitFor(second);
    const card2 = await turnInfo(page);
    const gaps2 = await gapsFor(p2, card2.year);
    expect(gaps2.wrong.length).toBeGreaterThan(0);
    await prepare(p2, gaps2.wrong[0]);
    await lockIn(p2);
    await winner.getByTestId('steal-button').click();
    await winner.getByTestId(`steal-gap-${gaps2.right[0]}`).click();
    await winner.getByTestId('steal-confirm').click();
    await expect(winner.getByTestId('steal-done')).toBeVisible();
    await checkHidden();
    await party.endStealWindow();
    await expect(host.getByTestId('reveal-steal-title')).toHaveText(first);
    await expect(host.getByTestId('reveal-steal').getByRole('img', { name: 'KRADNIE!' })).toBeVisible();
    await expect(dockOf(winner)).toContainText('3 karty');
    await party.setStealMs(0);
    await next(card2);
    await waitFor(third);
    await skipTurn(await turnInfo(page));

    // Round 2: the 4th card. The host ends the other turns. In the turn of the second player the first one trades 3
    // tokens for the 5th card: the last round starts.
    await rightTurn();
    await expect(dockOf(winner)).toContainText('4 karty');
    await waitFor(second);
    await winner.getByTestId('trade').click();
    await winner.getByTestId('spend-yes').click();
    await expect(dockOf(winner)).toContainText('5 kart');
    await expect(winner.getByRole('img', { name: '0 z 5 żetonów' })).toBeVisible();
    await expect(host.getByTestId('trade-notice')).toContainText(`${first} wymienia 3 żetony na kartę: `);
    await expect(host.getByTestId('last-round')).toHaveText('Ostatnia runda');
    await checkHidden();
    await skipTurn(await turnInfo(page));

    // The last turn of the last round: "Następny" shows the results
    await waitFor(third);
    await party.endClock();
    await expect(host.getByTestId('next-turn')).toContainText('Pokaż wyniki');
    await host.getByTestId('next-turn').click();

    await expect(host.getByTestId('host-end')).toBeVisible();
    // Three players: the winner's card (gold record), a small card each for 2nd and 3rd, all three in the hit list
    await expect(host.getByTestId('end-row')).toHaveCount(3);
    await expect(host.getByTestId('end-runner')).toHaveCount(2);
    await expect(host.getByTestId('end-winner-name')).toHaveText(first.toLocaleUpperCase('pl'));
    await expect(host.locator('[data-testid="end-row"][data-place="1"]')).toContainText(first);
    await expect(host.getByTestId('end-last-song')).toContainText('Ostatnia piosenka:');
    await expect(winner.getByTestId('phone-end-title')).toHaveText('Wygrywasz!');
    await expect(winner.getByTestId('phone-end-tag')).toHaveText('Złota płyta');
    for (const phone of Object.values(phones)) await expect(phone.getByTestId('phone-end')).toBeVisible();

    // Play again: the lobby with the same players, then a new game starts
    await host.getByTestId('play-again').click();
    await host.getByTestId('confirm-yes').click();
    await expect(host.getByTestId('player-count')).toContainText('3 gracze');
    await expect(host.getByTestId('target-summary')).toHaveText(`Gramy do ${TARGET} kart`);
    for (const phone of Object.values(phones)) await expect(phone.getByTestId('phone-lobby')).toBeVisible();
    await startGame(host);
    await expect(host.getByTestId('host-game')).toBeVisible();
    // Everybody starts with one card: the phones that watch show it in their dock
    await expect(host.getByTestId('active-player')).not.toHaveText('');
    const playing = ((await host.getByTestId('active-player').textContent()) ?? '').trim();
    for (const [name, phone] of Object.entries(phones)) {
      if (name !== playing) await expect(dockOf(phone)).toContainText('1 karta');
    }
  },
);
