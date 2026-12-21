import type { Page } from '@playwright/test';
import sharp from 'sharp';

import { PARTY_SEED, positionsFor, turnInfo } from '../e2e/partyTable';
import { askStep, expect, startGame, test } from '../e2e/support';
import { joinAs } from '../e2e/table';

const OUT_DIR = 'docs/images';
const PLAYERS = ['Emma', 'Leo', 'Maya', 'Sam'];
/** The default Selection clock. The script needs a few seconds of it. */
const CLOCK_MS = 60_000;

// The seed fixes the turn order and the cards, so a new run shows the same moment of the game.
test.use({ collections: 'sample', clockMs: CLOCK_MS, seed: PARTY_SEED });

/** A palette PNG is about a third of the size, so the repo stays light. */
const shoot = async (page: Page, name: string): Promise<void> =>
  void (await sharp(await page.screenshot({ animations: 'disabled' }))
    .png({ palette: true })
    .toFile(`${OUT_DIR}/${name}.png`));

const englishPhone = async (phone: Page, name: string): Promise<void> => {
  await phone.getByRole('radio', { name: 'EN', exact: true }).click();
  await joinAs(phone, name);
};

test('README screenshots', async ({ page, party }) => {
  const tv = await party.openTv();
  await tv.getByTestId('settings-open').click();
  await tv.getByTestId('lobby-settings').getByRole('radio', { name: 'EN', exact: true }).click();
  await tv.getByTestId('settings-close').click();
  await tv.getByTestId('spotify-connect').click();
  const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await picked;

  const phones: Record<string, Page> = { [PLAYERS[0]]: page };
  await page.goto('/');
  await englishPhone(page, PLAYERS[0]);

  for (const name of PLAYERS.slice(1)) {
    phones[name] = await party.openPhone();
    await englishPhone(phones[name], name);
  }

  await expect(tv.getByTestId('player-count')).toContainText(String(PLAYERS.length));
  await expect(tv.getByTestId('join-qr')).toBeVisible();
  await shoot(tv, 'tv-lobby');

  await startGame(tv);
  await expect(tv.getByTestId('active-player')).toHaveText(new RegExp(PLAYERS.join('|')));
  const name = ((await tv.getByTestId('active-player').textContent()) ?? '').trim();
  const phone = phones[name];
  await expect(phone.getByTestId('my-turn')).toBeVisible();
  const card = await turnInfo(page);
  const { right } = await positionsFor(phone, card.year);
  await shoot(tv, 'tv-turn');

  await phone.getByTestId(`position-${right[0]}`).click();
  await shoot(phone, 'phone-position');

  await phone.getByTestId('confirm-selection').click();
  await askStep(phone).getByTestId('ask-yes').click();
  await phone.getByTestId('answer-title').fill(card.title);
  await phone.getByTestId('answer-artist').fill(card.artist);
  await phone.getByTestId('give-answer').click();
  await expect(tv.getByTestId('reveal')).toBeVisible();
  await shoot(tv, 'tv-reveal');
});
