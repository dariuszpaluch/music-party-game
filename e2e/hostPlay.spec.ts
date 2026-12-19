import type { Page } from '@playwright/test';

import { giveAnswer, prepare } from './partyTable';
import { expect, OPEN_STEAL_MS, startGame, test, type Party } from './support';
import { activePhones, setUpTable } from './table';

test.use({ stealMs: OPEN_STEAL_MS });

const startWithoutPhones = async (party: Party, names: string[]) => {
  const tv = await party.openTv();
  await tv.getByTestId('spotify-connect').click();
  await expect(tv.getByTestId('spotify-state')).toHaveText('Spotify');
  const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await picked;
  await tv.getByTestId('collection-aaae0002').click();
  await expect(tv.getByTestId('collections-summary')).toHaveText('2 kolekcje · 4 piosenki');

  for (const name of names) {
    await tv.getByTestId('quick-add-name').fill(name);
    await tv.getByTestId('quick-add').click();
    await expect(tv.getByTestId('player-chip').filter({ hasText: name })).toBeVisible();
  }

  await startGame(tv);
  const active = ((await tv.getByTestId('active-player').textContent()) ?? '').trim();
  const card = (await (await tv.request.get('/__e2e/turn-card')).json()) as {
    title: string;
    artist: string;
    year: number;
  };
  const startYear = Number(
    await tv.getByTestId('tv-timeline').getByTestId('tv-card').locator('span').nth(1).textContent(),
  );
  const right = card.year >= startYear ? 1 : 0;

  return { tv, active, other: names.find((name) => name !== active) ?? '', card, right };
};

const expectPanelOnScreen = async (tv: Page): Promise<void> => {
  const box = await tv.getByTestId('host-play').boundingBox();
  const size = tv.viewportSize();
  expect(box && size && box.y + box.height <= size.height, 'the panel is on screen').toBe(true);
  expect(await tv.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
};

const row = (tv: Page, name: string) => tv.getByTestId('tv-player').filter({ hasText: name });

test(
  'a full turn of Phoneless players: position, answer, steal, check',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const { tv, active, other, right } = await startWithoutPhones(party, ['Babcia', 'Dziadek']);
    const step = tv.getByTestId('host-step');
    await expect(tv.getByTestId('turn-state')).toHaveText(`Host klika za ${active} · wskaż miejsce`);
    await expect(tv.getByTestId('host-plays-for')).toHaveText(`host gra za ${active}`);

    await expect(step).toHaveText('Krok 1 z 4 · miejsce');
    await expect(tv.getByTestId('host-place-confirm')).toBeDisabled();
    await tv.getByTestId(`host-position-${1 - right}`).click();
    await expect(tv.getByTestId('host-place-confirm')).toBeEnabled();
    await tv.getByTestId(`host-position-${right}`).click();
    await tv.getByTestId('host-place-confirm').click();

    await expect(step).toHaveText('Krok 2 z 4 · czas na odpowiedź');
    await expect(tv.getByTestId('turn-state')).toHaveText('Miejsce zapisane · zapytaj o tytuł');
    await expectPanelOnScreen(tv);
    await tv.getByTestId('host-title').fill('nie ta piosenka');
    await tv.getByTestId('host-artist').fill('nikt');
    await tv.getByTestId('host-next').click();

    await expect(tv.getByTestId('turn-state')).toHaveText('Krok 3 z 4 · kto kradnie?');
    await tv.getByTestId('host-steal-for').filter({ hasText: other }).click();
    await expect(tv.getByTestId('host-play')).toContainText(`${other} kradnie`);
    await expectPanelOnScreen(tv);
    await tv.getByTestId(`host-position-${1 - right}`).click();
    await expect(tv.getByTestId('steal-position')).toContainText(other);
    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();
    await expect(tv.getByTestId('host-play')).toContainText(`${other} kradnie`);
    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();
    await expect(tv.getByTestId('host-steal-for').filter({ hasText: other })).toBeVisible();
    await tv.getByTestId('host-end-steal').click();

    await expect(tv.getByTestId('reveal')).toBeVisible();
    await expect(step).toHaveText('Krok 4 z 4');
    await expect(tv.getByTestId('verdict-give')).toHaveText('Dobrze · +1 żeton');
    await expect(tv.getByTestId('verdict-no')).toHaveText('Źle');
    await tv.getByTestId('verdict-give').click();
    await expect(tv.getByTestId('reveal-token-won')).toBeVisible();
    await expect(row(tv, active).getByTestId('tv-card-count')).toBeVisible();
    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();
    await expect(tv.getByTestId('verdict-give')).toBeVisible();
    await tv.getByTestId('verdict-no').click();
    await expect(tv.getByTestId('reveal-token-won')).toBeHidden();

    await tv.getByTestId('next-turn').click();
    await expect(tv.getByTestId('active-player')).toHaveText(other);
    await expect(step).toHaveText('Krok 1 z 4 · miejsce');
  },
);

test('the host steals and trades for a player from the player list', { tag: '@desktop-only' }, async ({ party }) => {
  const { tv, active, other, card, right } = await startWithoutPhones(party, ['Babcia', 'Dziadek']);
  await expect(tv.getByTestId('row-trade')).toHaveCount(0);
  await expect(tv.getByTestId('row-steal')).toHaveCount(0);

  await tv.getByTestId(`host-position-${right}`).click();
  await tv.getByTestId('host-place-confirm').click();
  await tv.getByTestId('host-title').fill(card.title);
  await tv.getByTestId('host-artist').fill(card.artist);
  await tv.getByTestId('host-next').click();

  await row(tv, other).getByTestId('row-steal').click();
  await expect(row(tv, other).getByTestId('row-steal')).toHaveCount(0);
  await tv.getByTestId(`host-position-${1 - right}`).click();
  await expect(tv.getByTestId('steal-position')).toContainText(other);
  await tv.getByTestId('host-end-steal').click();
  await expect(tv.getByTestId('reveal-token-won')).toBeVisible();

  await expect(row(tv, active).getByTestId('tv-card-count')).toHaveText('2');
  await row(tv, active).getByTestId('row-trade').click();
  await expect(tv.getByTestId('trade-notice')).toContainText(active);
  await expect(row(tv, active).getByTestId('tv-card-count')).toHaveText('3');
  await expect(row(tv, active).getByTestId('row-trade')).toHaveCount(0);
});

test(
  'on the turn of a player with a phone the host steals for a guest without one and selects the position on the TV',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    await tv.getByTestId('quick-add-name').fill('Babcia');
    await tv.getByTestId('quick-add').click();
    await expect(tv.getByTestId('player-chip').filter({ hasText: 'Babcia' })).toBeVisible();
    await startGame(tv);
    const { name, active } = await activePhones(tv, phones);
    test.skip(!active, `${name} is a Phoneless player`);

    await prepare(active, 0);
    await giveAnswer(active);
    await row(tv, 'Babcia').getByTestId('row-steal').click();
    await expect(tv.getByTestId('host-position-1')).toBeVisible();
    await tv.getByTestId('host-position-1').click();
    await expect(tv.getByTestId('steal-position')).toContainText('Babcia');
    await party.endStealWindow();
    await expect(tv.getByTestId('reveal')).toBeVisible();
  },
);

test('the host steals for a Phoneless player with a Turn skip', { tag: '@desktop-only' }, async ({ party }) => {
  const { tv, right } = await startWithoutPhones(party, ['Babcia', 'Dziadek']);
  await tv.getByTestId('game-settings-open').click();
  await tv.getByTestId('settings-players').click();
  await tv.getByTestId('add-player-name').fill('Wnuczek');
  await tv.getByTestId('add-player').click();
  await expect(tv.getByTestId('dialog-player').filter({ hasText: 'Wnuczek' })).toBeVisible();
  await tv.getByTestId('players-close').click();
  await tv.getByTestId('settings-close').click();
  await expect(row(tv, 'Wnuczek').getByTestId('tv-turn-skip')).toHaveText('od następnej rundy');

  await tv.getByTestId(`host-position-${right}`).click();
  await tv.getByTestId('host-place-confirm').click();
  await tv.getByTestId('host-title').fill('nie ta piosenka');
  await tv.getByTestId('host-artist').fill('nikt');
  await tv.getByTestId('host-next').click();

  await expect(tv.getByTestId('host-steal-for').filter({ hasText: 'Wnuczek' })).toBeVisible();
  await row(tv, 'Wnuczek').getByTestId('row-steal').click();
  await tv.getByTestId(`host-position-${1 - right}`).click();
  await expect(tv.getByTestId('steal-position')).toContainText('Wnuczek');
});
