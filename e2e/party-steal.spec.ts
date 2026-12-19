import { positionsFor, giveAnswer, openParty, PARTY_SEED, prepare, turnInfo } from './partyTable';
import { expect, expectTokens, myTimelineYears, OPEN_STEAL_MS, test } from './support';

test.use({ seed: PARTY_SEED, covers: true, stealMs: OPEN_STEAL_MS });

test(
  'a steal with the wrong position costs a token, and a reload of the host screen loses nothing',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones, order, checkHidden, waitFor, next, skipTurn } = await openParty(party, page);
    const [first, second, third] = order;
    await waitFor(first);
    await skipTurn(await turnInfo(page));
    await waitFor(second);
    await skipTurn(await turnInfo(page));

    const p3 = await waitFor(third);
    const card = await turnInfo(page);
    const positions = await positionsFor(p3, card.year);
    await prepare(p3, positions.right[0]);
    await host.reload();
    await expect(host.getByTestId('active-player')).toHaveText(third);
    await expect(host.getByTestId('round')).toHaveText('Runda 1');
    await expect(host.getByTestId('mystery-card')).toBeVisible();
    await expect(host.getByTestId('tv-card-count')).toHaveCount(3);
    await checkHidden();
    await giveAnswer(p3);

    const fool = phones[first];
    await fool.getByTestId('steal-button').click();
    await fool.getByTestId(`steal-position-${positions.right[0] === 0 ? 1 : 0}`).click();
    await fool.getByTestId('steal-confirm').click();
    await expect(host.getByTestId('reveal')).toBeVisible();
    await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
    await expect(host.getByTestId('reveal-steal')).toHaveAttribute('data-stolen-by', 'none');
    await expect(fool.getByTestId('phone-steal-result')).toContainText('Kradzież nieudana');
    await expectTokens(fool, 1);
    expect(await myTimelineYears(p3)).toHaveLength(2);

    await host.reload();
    await expect(host.getByTestId('reveal')).toBeVisible();
    await next(card);
  },
);
