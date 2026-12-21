import type { Page } from '@playwright/test';
import sharp from 'sharp';

import { PARTY_SEED, positionsFor, turnInfo } from '../e2e/partyTable';
import { askStep, expect, startGame, test } from '../e2e/support';
import { joinAs } from '../e2e/table';
import type { ClockName } from '../src/shared/game';

const OUT_DIR = 'docs/images';
const PLAYERS = ['Emma', 'Leo', 'Maya', 'Sam'];
/**
 * Every Turn clock. 60 s is the default Selection clock, so the TV shows a natural time. On a slow machine a clock
 * can run out before a shot: then `shoot` stops the run, and does not save a wrong image.
 */
const CLOCK_MS = 60_000;

// The seed fixes the turn order and the cards, so a new run shows the same moment of the game.
test.use({ collections: 'sample', clockMs: CLOCK_MS, seed: PARTY_SEED });

/**
 * A palette PNG is about a third of the size, so the repo stays light. `clock`: the Clock that must still run after
 * the shot (so it ran during the shot too); else the run fails and no file is written.
 */
const shoot = async (page: Page, name: string, clock?: ClockName): Promise<void> => {
  const image = await page.screenshot({ animations: 'disabled' });
  const running = clock && (await turnInfo(page)).clock;

  if (clock && (running?.name !== clock || running.endsAt === null || running.endsAt <= Date.now())) {
    throw new Error(`The ${clock} clock ran out before the shot "${name}". The machine was too slow: run it again.`);
  }

  await sharp(image).png({ palette: true }).toFile(`${OUT_DIR}/${name}.png`);
};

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
  await shoot(tv, 'tv-turn', 'selection');

  await phone.getByTestId(`position-${right[0]}`).click();
  await shoot(phone, 'phone-position', 'selection');

  await phone.getByTestId('confirm-selection').click();
  await askStep(phone).getByTestId('ask-yes').click();
  await phone.getByTestId('answer-title').fill(card.title);
  await phone.getByTestId('answer-artist').fill(card.artist);
  await phone.getByTestId('give-answer').click();
  await expect(tv.getByTestId('reveal')).toBeVisible();
  await shoot(tv, 'tv-reveal', 'autoAdvance');
});
