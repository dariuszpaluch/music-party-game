import type { Page } from '@playwright/test';
import { writeFile } from 'fs/promises';

import { giveAnswer, PARTY_SEED, positionsFor, turnInfo } from '../e2e/partyTable';
import { askStep, expect, OPEN_STEAL_MS, type Party, startGame, test } from '../e2e/support';
import type { AvatarId } from '../src/shared/avatars';
import { DEFAULT_SETTINGS, DEFAULT_TARGET, START_TOKENS } from '../src/shared/game';
import { type Device, frameScreenshot } from './screenshotsFrame';

const OUT_DIR = 'docs/images';
const PLAYERS: { name: string; avatar: AvatarId }[] = [
  { name: 'Emma', avatar: 'avatar-1' },
  { name: 'Leo', avatar: 'avatar-5' },
  { name: 'Maya', avatar: 'avatar-9' },
  { name: 'Sam', avatar: 'avatar-13' },
  { name: 'Nora', avatar: 'avatar-20' },
  { name: 'Max', avatar: 'avatar-26' },
];
const LAST_PLAYER = PLAYERS[PLAYERS.length - 1].name;
const MS_PER_S = 1_000;
const DEFAULT_SELECTION_CLOCK_MS = DEFAULT_SETTINGS.times.selection * MS_PER_S;
const CARDS_IN_TURN_SHOT = 8;
const MAX_TURNS = 40;
/** The player list of a smaller TV scrolls with 6 players. */
const TV_SIZE_FOR_ALL_PLAYERS = { width: 1920, height: 1080 };
/** Moments of the TV shows, in ms from their start. */
const HIT_SHOW_MS = 2_900;
const STEAL_SHOW_MS = 6_300;
const END_SHOW_MS = 3_000;

test.use({
  collections: 'sample',
  clockMs: DEFAULT_SELECTION_CLOCK_MS,
  seed: PARTY_SEED,
  motion: true,
  stealMs: OPEN_STEAL_MS,
});
test.setTimeout(180_000);

type ImageName = `${Device}-${string}`;

const save = async (image: Buffer, name: ImageName): Promise<void> =>
  writeFile(`${OUT_DIR}/${name}.png`, await frameScreenshot(image, name.startsWith('tv-') ? 'tv' : 'phone'));

/** `page.screenshot` moves an animation to its end, which is an empty clock. Without the animation the ring shows the time left. */
const CLOCK_RING_STILL = 'circle[stroke-dashoffset] { animation: none !important; }';

const shoot = async (page: Page, name: ImageName): Promise<void> =>
  save(await page.screenshot({ animations: 'disabled', style: CLOCK_RING_STILL }), name);

/** Stops every animation of the page at the same moment, so a show looks the same in each run. */
const shootShowAt = async (page: Page, name: ImageName, showMs: number): Promise<void> => {
  await page.evaluate((ms) => {
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = ms;
    }
  }, showMs);
  await save(await page.screenshot(), name);
};

const joinInEnglish = async (phone: Page, { name, avatar }: (typeof PLAYERS)[number]): Promise<void> => {
  await phone.getByRole('radio', { name: 'EN', exact: true }).click();
  await phone.getByTestId('name-input').fill(name);
  await phone.locator(`[data-avatar="${avatar}"]`).click();

  if (name === LAST_PLAYER) {
    await shoot(phone, 'phone-join');
  }

  await phone.getByTestId('join-button').click();
  await expect(phone.getByTestId('my-name')).toHaveText(name);
};

const openLobby = async (page: Page, party: Party): Promise<{ tv: Page; phones: Record<string, Page> }> => {
  const tv = await party.openTv();
  await tv.getByTestId('settings-open').click();
  await tv.getByTestId('lobby-settings').getByRole('radio', { name: 'EN', exact: true }).click();
  await tv.getByTestId('settings-close').click();
  await tv.getByTestId('spotify-connect').click();
  const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await picked;
  await page.goto('/');
  const phones: Record<string, Page> = {};

  for (const player of PLAYERS) {
    const phone = player === PLAYERS[0] ? page : await party.openPhone();
    await joinInEnglish(phone, player);
    phones[player.name] = phone;
  }

  await expect(tv.getByTestId('player-count')).toContainText(String(PLAYERS.length));
  await expect(tv.getByTestId('join-qr')).toBeVisible();

  return { tv, phones };
};

/** One player, the star, collects Cards with right positions and Steals until the Target number of Cards. */
test('README screenshots', async ({ page, party }) => {
  const { tv, phones } = await openLobby(page, party);
  await shoot(tv, 'tv-lobby');
  await startGame(tv);

  const star = (await turnInfo(page)).order[0];
  const starPhone = phones[star];
  let cards = 1;
  let tokens = START_TOKENS;

  const starTurn = async (): Promise<void> => {
    const card = await turnInfo(page);
    const position = (await positionsFor(starPhone, card.year)).right[0];
    const isTurnShot = cards === CARDS_IN_TURN_SHOT;

    await starPhone.getByTestId(`position-${position}`).click();

    if (isTurnShot) {
      await shoot(starPhone, 'phone-position');
    }

    await starPhone.getByTestId('confirm-selection').click();

    if (isTurnShot) {
      await expect(tv.getByTestId('tv-timeline').getByTestId('mystery-card')).toBeVisible();
      const tvSize = tv.viewportSize() ?? TV_SIZE_FOR_ALL_PLAYERS;
      await tv.setViewportSize(TV_SIZE_FOR_ALL_PLAYERS);
      await shoot(tv, 'tv-turn');
      await tv.setViewportSize(tvSize);
    }

    await askStep(starPhone).getByTestId('ask-yes').click();
    await starPhone.getByTestId('answer-title').fill(card.title);
    await starPhone.getByTestId('answer-artist').fill(card.artist);
    await giveAnswer(starPhone);
    await expect(tv.getByTestId('steal-countdown')).toBeVisible();
    await party.endStealWindow();
    await expect(tv.getByTestId('reveal-animation')).toHaveAttribute('data-kind', 'hit');

    if (isTurnShot) {
      await shootShowAt(tv, 'tv-right-position', HIT_SHOW_MS);
    }

    cards += 1;
    tokens += 1;
  };

  const otherTurn = async (phone: Page): Promise<void> => {
    const { right, wrong } = await positionsFor(phone, (await turnInfo(page)).year);
    const hasStealTarget = cards !== CARDS_IN_TURN_SHOT && cards < DEFAULT_TARGET;
    const isStolen = hasStealTarget && tokens > 0 && wrong.length > 0;
    await phone.getByTestId(`position-${isStolen ? wrong[0] : right[0]}`).click();
    await phone.getByTestId('confirm-selection').click();
    await askStep(phone).getByTestId('ask-no').click();

    await expect(tv.getByTestId('steal-countdown')).toBeVisible();

    if (!isStolen) {
      await party.endStealWindow();
      await expect(tv.getByTestId('reveal-animation')).toBeVisible();

      return;
    }

    await starPhone.getByTestId('steal-button').click();
    await starPhone.getByTestId(`steal-position-${right[0]}`).click();
    const isLastSteal = cards === DEFAULT_TARGET - 1;

    if (isLastSteal) {
      await shoot(starPhone, 'phone-steal');
    }

    await starPhone.getByTestId('steal-confirm').click();
    await expect(tv.getByTestId('reveal-animation')).toHaveAttribute('data-kind', 'stolen');

    if (isLastSteal) {
      await shootShowAt(tv, 'tv-steal', STEAL_SHOW_MS);
    }

    cards += 1;
    tokens -= 1;
  };

  for (let turn = 0; turn < MAX_TURNS && !(await tv.getByTestId('tv-end').isVisible()); turn += 1) {
    const { order } = await turnInfo(page);
    const name = order[turn % order.length];
    await expect(phones[name].getByTestId('my-turn')).toBeVisible();
    await (name === star ? starTurn() : otherTurn(phones[name]));
    const skip = tv.getByTestId('reveal-skip');

    if (await skip.isVisible()) {
      await skip.click();
    }

    await tv.getByTestId('next-turn').click();
    await expect(tv.getByTestId('reveal')).toBeHidden();
  }

  await expect(tv.getByTestId('tv-end')).toBeVisible();
  await shootShowAt(tv, 'tv-end', END_SHOW_MS);
  await expect(starPhone.getByTestId('phone-end')).toBeVisible();
  await shootShowAt(starPhone, 'phone-end', END_SHOW_MS);
});
