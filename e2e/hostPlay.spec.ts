import type { Page } from '@playwright/test';

import { giveAnswer, prepare } from './partyTable';
import { expect, OPEN_STEAL_MS, startGame, test, type Party } from './support';
import { activePhones, setUpTable } from './table';

/** The first Turn goes to a phone, not to the Phoneless player who joined last. */
const PHONE_FIRST_SEED = 1;

test.use({ stealMs: OPEN_STEAL_MS });

const startWithoutPhones = async (party: Party, names: string[]) => {
  const tv = await party.openTv();
  await tv.getByTestId('spotify-connect').click();
  await expect(tv.getByTestId('spotify-state')).toHaveText('Spotify');
  const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await picked;
  await tv.getByTestId('collection-fx-mixed').click();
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

  return { tv, active, other: names.find((name) => name !== active) ?? '', card, startYear, right };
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
    const { tv, active, other, startYear, right } = await startWithoutPhones(party, ['Babcia', 'Dziadek']);
    const step = tv.getByTestId('host-step');
    const song = tv.getByTestId('turn-song');
    await expect(tv.getByTestId('host-plays-for')).toHaveText(`host gra za ${active}`);

    await expect(step).toHaveText('Wskaż miejsce');
    await expect(song).toContainText('piosenka gra');
    await expect(song).toContainText(/Wybór miejsca · \d+ s/);
    await expect(tv.getByTestId('turn-state')).toHaveCount(0);
    await expect(tv.getByTestId('mystery-card')).toHaveCount(0);
    await expect(tv.getByTestId('host-position-0')).toHaveText('Tutaj');
    expect((await tv.getByTestId('host-position-0').boundingBox())?.width).toBe(44);
    await expect(tv.getByTestId('host-place-confirm')).toBeDisabled();
    await tv.getByTestId(`host-position-${1 - right}`).click();
    await expect(tv.getByTestId(`host-position-${1 - right}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(tv.getByTestId(`host-position-${1 - right}`)).toContainText(active);
    await expect(tv.getByTestId('host-place-confirm')).toBeEnabled();
    await tv.getByTestId(`host-position-${right}`).click();
    await tv.getByTestId('host-place-confirm').click();

    await expect(step).toHaveText('Zapytaj o tytuł');
    await expect(song).toContainText(/Tytuł i wykonawca · \d+ s/);
    await expect(tv.getByTestId('turn-state')).toHaveCount(0);
    await expect(tv.getByTestId(`host-position-${right}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(tv.getByTestId('host-play')).toContainText('Po 600 s miejsce zostanie wysłane bez odpowiedzi.');
    await expectPanelOnScreen(tv);
    await tv.getByTestId('host-title').fill('nie ta piosenka');
    await tv.getByTestId('host-artist').fill('nikt');
    await tv.getByTestId('host-next').click();

    await expect(song.getByTestId('steal-countdown')).toBeVisible();
    await expect(tv.getByTestId('turn-state')).toHaveCount(0);
    await tv.getByTestId('host-steal-for').filter({ hasText: other }).click();
    await expect(tv.getByTestId('host-play')).toContainText(`${other} kradnie`);
    await expectPanelOnScreen(tv);
    await tv.getByTestId(`host-position-${1 - right}`).click();
    const thiefPlace = tv.getByTestId('tv-timeline').getByTestId('steal-position');
    await expect(thiefPlace).toHaveText(`${other}kradnie`);
    await expect(thiefPlace).toHaveAttribute('data-state', 'confirmed');
    await expect(song.getByTestId('steal-countdown')).toContainText(`${other} kradnie`);
    await expect(tv.getByTestId('tv-steal-tag')).toHaveCount(1);
    await expect(row(tv, other).getByTestId('tv-steal-tag')).toHaveText(
      `kradnie ${right === 1 ? 'przed' : 'po'} ${startYear}`,
    );
    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();
    await expect(tv.getByTestId('host-play')).toContainText(`${other} kradnie`);
    await tv.getByTestId('undo').click();
    await tv.getByTestId('confirm-yes').click();
    await expect(tv.getByTestId('host-steal-for').filter({ hasText: other })).toBeVisible();
    await expect(tv.getByTestId('host-end-steal')).toHaveText('Nikt nie kradnie');
    await tv.getByTestId('host-end-steal').click();

    await expect(tv.getByTestId('reveal')).toBeVisible();
    await expect(step).toHaveCount(0);
    await expect(tv.getByTestId('reveal-outcome')).toHaveText('dobre miejsce');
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
    await expect(step).toHaveText('Wskaż miejsce');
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

test.describe('with a phone in the first Turn', () => {
  test.use({ seed: PHONE_FIRST_SEED });

  test(
    'on the turn of a player with a phone the host steals for a guest without one and selects the position on the TV',
    { tag: '@desktop-only' },
    async ({ page, party }) => {
      const { tv, phones } = await setUpTable(party, page);
      await tv.getByTestId('quick-add-name').fill('Babcia');
      await tv.getByTestId('quick-add').click();
      await expect(tv.getByTestId('player-chip').filter({ hasText: 'Babcia' })).toBeVisible();
      await startGame(tv);
      const { active } = await activePhones(tv, phones);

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
});
