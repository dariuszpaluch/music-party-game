import type { Page } from '@playwright/test';
import sharp from 'sharp';

import { PARTY_SEED, positionsFor, turnInfo } from '../e2e/partyTable';
import { askStep, expect, startGame, test } from '../e2e/support';
import { joinAs } from '../e2e/table';
import { type ClockName, DEFAULT_SETTINGS } from '../src/shared/game';

const OUT_DIR = 'docs/images';
const PLAYERS = ['Emma', 'Leo', 'Maya', 'Sam'];
const MS_PER_S = 1_000;
const DEFAULT_SELECTION_CLOCK_MS = DEFAULT_SETTINGS.times.selection * MS_PER_S;

test.use({ collections: 'sample', clockMs: DEFAULT_SELECTION_CLOCK_MS, seed: PARTY_SEED });

const shoot = async (page: Page, name: string, clockStillRunning?: ClockName): Promise<void> => {
  const image = await page.screenshot({ animations: 'disabled' });
  const running = clockStillRunning && (await turnInfo(page)).clock;

  if (
    clockStillRunning &&
    (running?.name !== clockStillRunning || running.endsAt === null || running.endsAt <= Date.now())
  ) {
    throw new Error(
      `The ${clockStillRunning} Clock ran out before the shot "${name}". The machine was too slow: run it again.`,
    );
  }

  const smallPng = sharp(image).png({ palette: true });
  await smallPng.toFile(`${OUT_DIR}/${name}.png`);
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
