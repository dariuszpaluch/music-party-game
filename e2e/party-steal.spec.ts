// The simulated party, part 2: a steal with the wrong gap, and a reload of the host screen in the middle of a turn.
// See `party.spec.ts` for the whole picture. The first two turns end by the host so the test comes to the third fast.

import {
  expect,
  gapsFor,
  lockIn,
  openParty,
  PARTY_SEED,
  PARTY_TIMEOUT_MS,
  prepare,
  STEAL_WINDOW_MS,
  turnInfo,
  WINDOW_END,
} from './partyTable';
import { test } from './support';

test.use({ seed: PARTY_SEED, covers: true, stealMs: STEAL_WINDOW_MS });
test.beforeEach(() => test.setTimeout(PARTY_TIMEOUT_MS));

test(
  'a steal with the wrong gap costs a token, and a reload of the host screen loses nothing',
  { tag: '@flow' },
  async ({ page, party }) => {
    const { host, phones, order, checkHidden, waitFor, next, skipTurn } = await openParty(party, page);
    const [first, second, third] = order;
    await waitFor(first);
    await skipTurn(await turnInfo(page));
    await waitFor(second);
    await skipTurn(await turnInfo(page));

    // The third player picks a right gap; the host screen is reloaded in the middle of the turn
    const p3 = await waitFor(third);
    const card = await turnInfo(page);
    const gaps = await gapsFor(p3, card.year);
    await prepare(p3, gaps.right[0]);
    await host.reload();
    await expect(host.getByTestId('active-player')).toHaveText(third);
    await expect(host.getByTestId('round')).toHaveText('Runda 1');
    await expect(host.getByTestId('mystery-card')).toBeVisible();
    await expect(host.getByTestId('tv-card-count')).toHaveCount(3);
    await checkHidden();
    await lockIn(p3);

    // Another player pays a token for the other gap, which is wrong: the card stays with its player
    const fool = phones[first];
    await fool.getByTestId('steal-button').click();
    await fool.getByTestId(`steal-gap-${gaps.right[0] === 0 ? 1 : 0}`).click();
    await fool.getByTestId('steal-yes').click();
    await expect(fool.getByTestId('steal-done')).toBeVisible();
    await checkHidden();
    await expect(host.getByTestId('reveal')).toBeVisible(WINDOW_END);
    await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
    await expect(host.getByTestId('reveal-steal')).toHaveAttribute('data-stolen-by', 'none');
    await expect(fool.getByTestId('phone-steal-result')).toContainText('Kradzież nieudana');
    await expect(fool.getByTestId('tokens-value')).toHaveText('1 / 5');
    await expect(p3.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(2);

    // A reload of the host screen on the reveal keeps the reveal
    await host.reload();
    await expect(host.getByTestId('reveal')).toBeVisible();
    await next(card);
  },
);
