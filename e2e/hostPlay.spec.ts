import type { Page } from '@playwright/test';

import { lockIn, prepare } from './partyTable';
import { expect, OPEN_STEAL_MS, startGame, test, type Party } from './support';
import { activePhones, setUpTable } from './table';

test.use({ stealMs: OPEN_STEAL_MS });

const startWithoutPhones = async (party: Party, names: string[]) => {
  const host = await party.openHost();
  await host.getByTestId('spotify-connect').click();
  await expect(host.getByTestId('spotify-state')).toHaveText('Spotify');
  const picked = host.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await host.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await picked;
  await host.getByTestId('deck-aaae0002').click();
  await expect(host.getByTestId('decks-summary')).toHaveText('2 talie · 4 piosenki');

  for (const name of names) {
    await host.getByTestId('quick-add-name').fill(name);
    await host.getByTestId('quick-add').click();
    await expect(host.getByTestId('player-chip').filter({ hasText: name })).toBeVisible();
  }

  await startGame(host);
  const active = ((await host.getByTestId('active-player').textContent()) ?? '').trim();
  const card = (await (await host.request.get('/__e2e/turn-card')).json()) as {
    title: string;
    artist: string;
    year: number;
  };
  const startYear = Number(
    await host.getByTestId('tv-timeline').getByTestId('tv-card').locator('span').nth(1).textContent(),
  );
  const right = card.year >= startYear ? 1 : 0;

  return { host, active, other: names.find((name) => name !== active) ?? '', card, right };
};

const expectPanelOnScreen = async (host: Page): Promise<void> => {
  const box = await host.getByTestId('host-play').boundingBox();
  const size = host.viewportSize();
  expect(box && size && box.y + box.height <= size.height, 'the panel is on screen').toBe(true);
  expect(await host.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
};

const row = (host: Page, name: string) => host.getByTestId('tv-player').filter({ hasText: name });

test('a full turn without phones: gap, answer, steal, check', { tag: '@desktop-only' }, async ({ party }) => {
  const { host, active, other, right } = await startWithoutPhones(party, ['Babcia', 'Dziadek']);
  const step = host.getByTestId('host-step');
  await expect(host.getByTestId('turn-state')).toHaveText(`Host klika za ${active} · wskaż lukę`);
  await expect(host.getByTestId('host-plays-for')).toHaveText(`host gra za ${active}`);

  await expect(step).toHaveText('Krok 1 z 4 · miejsce');
  await expect(host.getByTestId('host-place-confirm')).toBeDisabled();
  await host.getByTestId(`host-gap-${1 - right}`).click();
  await expect(host.getByTestId('host-place-confirm')).toBeEnabled();
  await host.getByTestId(`host-gap-${right}`).click();
  await host.getByTestId('host-place-confirm').click();

  // Step 2: the answer. A wrong text is not accepted by the app, so the host judges at step 4
  await expect(step).toHaveText('Krok 2 z 4 · tytuł');
  await expect(host.getByTestId('turn-state')).toHaveText('Luka zapisana · zapytaj o tytuł');
  await expectPanelOnScreen(host);
  await host.getByTestId('host-title').fill('nie ta piosenka');
  await host.getByTestId('host-artist').fill('nikt');
  await host.getByTestId('host-next').click();

  await expect(host.getByTestId('turn-state')).toHaveText('Krok 3 z 4 · kto kradnie?');
  await host.getByTestId('host-steal-for').filter({ hasText: other }).click();
  await expect(host.getByTestId('host-play')).toContainText(`${other} kradnie`);
  await expectPanelOnScreen(host);
  await host.getByTestId(`host-gap-${1 - right}`).click();
  await expect(host.getByTestId('steal-gap')).toContainText(other);
  await host.getByTestId('undo').click();
  await host.getByTestId('confirm-yes').click();
  await expect(host.getByTestId('host-play')).toContainText(`${other} kradnie`);
  await host.getByTestId('undo').click();
  await host.getByTestId('confirm-yes').click();
  await expect(host.getByTestId('host-steal-for').filter({ hasText: other })).toBeVisible();
  await host.getByTestId('host-end-steal').click();

  await expect(host.getByTestId('reveal')).toBeVisible();
  await expect(step).toHaveText('Krok 4 z 4');
  await expect(host.getByTestId('verdict-give')).toHaveText('Dobrze · +1 żeton');
  await expect(host.getByTestId('verdict-no')).toHaveText('Źle');
  await host.getByTestId('verdict-give').click();
  await expect(host.getByTestId('reveal-token-won')).toBeVisible();
  await expect(row(host, active).getByTestId('tv-card-count')).toBeVisible();
  await host.getByTestId('undo').click();
  await host.getByTestId('confirm-yes').click();
  await expect(host.getByTestId('verdict-give')).toBeVisible();
  await host.getByTestId('verdict-no').click();
  await expect(host.getByTestId('reveal-token-won')).toBeHidden();

  await host.getByTestId('next-turn').click();
  await expect(host.getByTestId('active-player')).toHaveText(other);
  await expect(step).toHaveText('Krok 1 z 4 · miejsce');
});

test('the host steals and trades for a player from the player list', { tag: '@desktop-only' }, async ({ party }) => {
  const { host, active, other, card, right } = await startWithoutPhones(party, ['Babcia', 'Dziadek']);
  await expect(host.getByTestId('row-trade')).toHaveCount(0);
  await expect(host.getByTestId('row-steal')).toHaveCount(0);

  await host.getByTestId(`host-gap-${right}`).click();
  await host.getByTestId('host-place-confirm').click();
  await host.getByTestId('host-title').fill(card.title);
  await host.getByTestId('host-artist').fill(card.artist);
  await host.getByTestId('host-next').click();

  await row(host, other).getByTestId('row-steal').click();
  await expect(row(host, other).getByTestId('row-steal')).toHaveCount(0);
  await host.getByTestId(`host-gap-${1 - right}`).click();
  await expect(host.getByTestId('steal-gap')).toContainText(other);
  await host.getByTestId('host-end-steal').click();
  await expect(host.getByTestId('reveal-token-won')).toBeVisible();

  await expect(row(host, active).getByTestId('tv-card-count')).toHaveText('2');
  await row(host, active).getByTestId('row-trade').click();
  await expect(host.getByTestId('trade-notice')).toContainText(active);
  await expect(row(host, active).getByTestId('tv-card-count')).toHaveText('3');
  await expect(row(host, active).getByTestId('row-trade')).toHaveCount(0);
});

test(
  'on the turn of a player with a phone the host steals for a guest without one and picks the gap on the TV',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await host.getByTestId('quick-add-name').fill('Babcia');
    await host.getByTestId('quick-add').click();
    await expect(host.getByTestId('player-chip').filter({ hasText: 'Babcia' })).toBeVisible();
    await startGame(host);
    const { name, active } = await activePhones(host, phones);
    // The turn order is random: the test needs a phone player on turn
    test.skip(!active, `${name} has no phone`);

    await prepare(active, 0);
    await lockIn(active);
    await row(host, 'Babcia').getByTestId('row-steal').click();
    // The TV shows the gaps of the thief although the active player has a phone
    await expect(host.getByTestId('host-gap-1')).toBeVisible();
    await host.getByTestId('host-gap-1').click();
    await expect(host.getByTestId('steal-gap')).toContainText('Babcia');
    await party.endStealWindow();
    await expect(host.getByTestId('reveal')).toBeVisible();
  },
);
