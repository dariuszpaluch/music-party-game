import type { Page } from '@playwright/test';

import { SCENE_IDS } from '../src/frontend/shared/rules';
import { expect, startGame, test } from './support';
import { setUpTable } from './table';

const MAX_BAR_PX = 64;
const SCENE_MS = 5_000;

/** Stops the clock of the page, so the Intro does not go on while the test looks at it. */
const stopPageClock = async (tv: Page): Promise<void> => {
  await tv.clock.install();
  await tv.clock.pauseAt(Date.now() + SCENE_MS);
};

const playIntroToTheEnd = async (tv: Page): Promise<void> => {
  for (const id of SCENE_IDS) {
    await expect(tv.getByTestId(`intro-scene-${id}`)).toBeVisible();
    await tv.clock.runFor(SCENE_MS);
  }
};

test(
  '"Start gry" plays the intro first; "Wróć do lobby" stops it, and "Zaczynamy" starts the game',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await stopPageClock(tv);

    await tv.getByTestId('start-game').click();
    await expect(tv.getByTestId('intro')).toBeVisible();
    await expect(tv.getByTestId('intro-scene-start')).toContainText('Na start: 2 żetony i 1 karta');
    await expect(tv.getByTestId('intro-scene-listen')).toContainText('Masz 60 s');
    await expect(tv.getByTestId('intro-scene-win')).toContainText('zdobywa złotą płytę!');
    await expect(tv.getByTestId('tv-game')).toBeHidden();
    await expect(page.getByTestId('phone-lobby')).toBeVisible();

    await tv.reload();
    await expect(tv.getByTestId('intro')).toBeVisible();
    await party.joinByApi('Tomek');
    await tv.getByTestId('intro-back-to-lobby').click();
    await expect(tv.getByTestId('intro')).toBeHidden();
    await expect(tv.getByTestId('tv-lobby')).toContainText('Tomek');
    await expect(tv.getByTestId('start-game')).toBeEnabled();

    await tv.getByTestId('start-game').click();
    await tv.getByTestId('intro-go').click();
    await expect(tv.getByTestId('intro')).toBeHidden();
    await expect(tv.getByTestId('tv-game')).toBeVisible();

    await tv.reload();
    await expect(tv.getByTestId('tv-game')).toBeVisible();
    await expect(tv.getByTestId('intro')).toBeHidden();
  },
);

test(
  'the game starts with no click after the last scene, and "Pokaż animację" goes back to the rules',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await stopPageClock(tv);

    await tv.getByTestId('rules-open').click();
    await tv.getByTestId('rules-animation').click();
    await playIntroToTheEnd(tv);
    await expect(tv.getByTestId('rules-screen')).toBeVisible();
    await expect(tv.getByTestId('intro')).toBeHidden();
    await tv.getByTestId('rules-close').click();

    await tv.getByTestId('start-game').click();
    await playIntroToTheEnd(tv);
    await expect(tv.getByTestId('tv-game')).toBeVisible();
  },
);

test(
  'the Phone host starts the Intro, goes back to the Lobby, and skips the next Intro with the TV page closed',
  { tag: '@phone-only' },
  async ({ page: phoneHost, party }) => {
    const { tv, phones } = await setUpTable(party, phoneHost);
    await stopPageClock(tv);
    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('phone-host').selectOption({ label: 'Kasia' });
    await tv.getByTestId('settings-close').click();
    const sheet = phoneHost.getByTestId('host-sheet');
    const introWindow = phoneHost.getByTestId('window-above-sheet');

    await phoneHost.getByTestId('host-sheet-open').click();
    await expect(sheet.getByTestId('start-game'), 'in view with no scroll').toBeInViewport({ ratio: 1 });
    await sheet.getByTestId('start-game').click();
    await expect(tv.getByTestId('intro')).toBeVisible();
    await expect(introWindow).toBeVisible();

    await phoneHost.reload();
    await expect(introWindow).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await expect(phones.Ola.getByTestId('phone-lobby')).toBeVisible();
    await expect(phones.Ola.getByTestId('window-above-sheet')).toHaveCount(0);

    await introWindow.getByTestId('intro-back-to-lobby').click();
    await expect(tv.getByTestId('intro')).toBeHidden();
    await expect(introWindow).toHaveCount(0);
    await expect(sheet.getByTestId('collections')).toBeVisible();
    await expect(sheet.getByTestId('start-game')).toBeEnabled();

    await tv.getByTestId('start-game').click();
    await expect(introWindow).toBeVisible();
    await tv.close();
    await introWindow.getByTestId('intro-go').click();

    await expect(phoneHost.getByTestId('phone-game')).toBeVisible();
    await expect(introWindow).toHaveCount(0);
    await expect(sheet).toHaveCount(0);
    await expect((await party.openTv()).getByTestId('tv-game')).toBeVisible();
  },
);

test.describe('with motion', () => {
  test.use({ motion: true });

  test(
    'a click on a step of the intro shows its scene, and the intro goes on from there',
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const { tv } = await setUpTable(party, page);
      await tv.getByTestId('start-game').click();
      const delay = (id: string) =>
        tv.getByTestId(`intro-scene-${id}`).evaluate((scene) => getComputedStyle(scene).animationDelay);

      await tv.getByTestId('intro-step-4').click();
      expect(await delay('steal')).toBe('0s');
      expect(await delay('trade')).toBe('5s');
      expect(await delay('start')).toBe('-20s');

      await tv.getByTestId('intro-step-0').click();
      expect(await delay('start')).toBe('0s');
      expect(await delay('win'), 'the last of seven scenes starts after 30 s').toBe('30s');
      await expect(tv.getByTestId('intro-scene-start'), 'the intro plays once').toHaveCSS(
        'animation-iteration-count',
        '1',
      );
    },
  );
});

test(
  'the rules open on the TV from the info icon, with the animation and back to the game',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await startGame(tv);

    await tv.getByTestId('rules-open').click();
    const rules = tv.getByTestId('rules-screen');
    await expect(rules).toContainText('Zasady gry');
    await expect(rules).toContainText('Masz 60 s na wskazanie miejsca');
    await expect(rules).toContainText('TAK: masz 10 s (na głos) lub 20 s (wpisywanie)');
    await expect(rules).toContainText('Wymiana');

    await tv.getByTestId('rules-animation').click();
    await expect(tv.getByTestId('intro')).toBeVisible();
    await tv.getByTestId('intro-back-to-rules').click();
    await expect(rules).toBeVisible();

    const tiles = rules.getByRole('listitem');
    await expect(tiles.getByRole('heading')).toHaveText([
      'Cel gry',
      'Na start',
      'Twoja tura',
      'Pomiń piosenkę · 1 żeton',
      'Tytuł · +1 żeton',
      'Kradzież · 1 żeton',
      'Odsłona',
      'Wymiana',
    ]);

    for (const tile of await tiles.all()) {
      await expect(tile, 'the whole rule is in view').toBeInViewport({ ratio: 1 });
      const icon = await tile.locator('svg').boundingBox();
      const title = await tile.getByRole('heading').boundingBox();

      if (!icon || !title) {
        throw new Error('the rule is not laid out');
      }

      expect(icon.x + icon.width, 'the icon is beside the title').toBeLessThan(title.x);
      expect(icon.y + icon.height / 2).toBeGreaterThan(title.y);
      expect(icon.y + icon.height / 2).toBeLessThan(title.y + title.height);
    }

    expect(await rules.evaluate((screen) => screen.scrollHeight - screen.clientHeight)).toBe(0);

    await tv.getByTestId('rules-close').click();
    await expect(rules).toBeHidden();
    await expect(tv.getByTestId('tv-game')).toBeVisible();
  },
);

test(
  'the last scene shows one bar for each card of the target, and all of them fit at 1280x720',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await tv.setViewportSize({ width: 1280, height: 720 });
    await stopPageClock(tv);

    for (const target of [5, 10, 15, 20]) {
      expect((await tv.request.post('/api/host/game/target', { data: { target } })).ok()).toBe(true);
      await expect(tv.getByTestId('target-summary')).toHaveText(`Gramy do ${target} kart`);
      await tv.getByTestId('start-game').click();
      await tv.getByTestId('intro-step-6').click();

      const scene = tv.getByTestId('intro-scene-win');
      await expect(scene).toContainText(`${target} / ${target}`);
      const bars = scene.getByTestId('intro-win-bars').locator(':scope > *');
      await expect(bars).toHaveCount(target);
      await expect(bars.first()).toBeInViewport({ ratio: 1 });
      await expect(bars.last()).toBeInViewport({ ratio: 1 });
      const widths = await bars.evaluateAll((all) => all.map((bar) => bar.getBoundingClientRect().width));
      expect(Math.max(...widths)).toBeLessThanOrEqual(MAX_BAR_PX);
      expect(Math.min(...widths)).toBeGreaterThan(MAX_BAR_PX / 2);

      await tv.getByTestId('intro-back-to-lobby').click();
      await expect(tv.getByTestId('intro')).toBeHidden();
    }
  },
);

test(
  'the rules open on the phone from the info icon, in English, and the back arrow returns',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);

    await page.getByRole('radio', { name: 'EN', exact: true }).click();
    await page.getByTestId('rules-open').click();
    const rules = page.getByTestId('phone-rules');
    await expect(rules).toContainText('Rules');
    await expect(rules).toContainText('You have 60 s to select the position');
    await tv.request.post('/api/host/game/target', { data: { target: 15 } });
    await tv.request.post('/api/host/game/settings', { data: { times: { selection: 45 } } });
    await expect(rules, 'a change by the host shows in the open rules').toContainText('Collect 15 cards');
    await expect(rules).toContainText('You have 45 s to select the position');
    await page.setViewportSize({ width: 320, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

    await page.getByTestId('rules-back').click();
    await expect(rules).toBeHidden();
    await expect(page.getByTestId('phone-lobby')).toBeVisible();
  },
);

test.describe('reduced motion', () => {
  test.use({ colorScheme: 'dark', reducedMotion: 'reduce' });

  test('the intro shows one still scene and the steps switch it', { tag: '@phone-only' }, async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await tv.emulateMedia({ reducedMotion: 'reduce' });
    await stopPageClock(tv);
    await tv.getByTestId('start-game').click();

    await expect(tv.getByTestId('intro-scene-start')).toBeVisible();
    await expect(tv.getByTestId('intro-scene-steal')).toBeHidden();

    const scene = tv.getByTestId('intro-scene-start');
    const stage = await scene.boundingBox();
    const picture = await scene.getByTestId('intro-picture').locator(':scope > *').boundingBox();
    const caption = await scene.getByTestId('intro-caption').boundingBox();

    if (!stage || !picture || !caption) {
      throw new Error('the scene is not laid out');
    }

    const spaceUnderPicture = caption.y - (picture.y + picture.height);
    expect(spaceUnderPicture).toBeLessThanOrEqual(56);
    const spaceAbovePicture = picture.y - stage.y;
    const spaceUnderCaption = stage.y + stage.height - (caption.y + caption.height);
    expect(Math.abs(spaceAbovePicture - spaceUnderCaption)).toBeLessThanOrEqual(2);

    await tv.getByTestId('intro-step-4').click();
    await expect(tv.getByTestId('intro-scene-steal')).toBeVisible();
    await expect(tv.getByTestId('intro-scene-start')).toBeHidden();
  });

  for (const { lang, wrong } of [
    { lang: 'PL', wrong: 'złe miejsce' },
    { lang: 'EN', wrong: 'wrong position' },
  ]) {
    test(
      `the card of the steal scene stays between the steps and the title at 1440x810 and 1280x720 (${lang})`,
      { tag: '@phone-only' },
      async ({ page, party }) => {
        const { tv } = await setUpTable(party, page);
        await tv.emulateMedia({ reducedMotion: 'reduce' });
        await tv.getByTestId('settings-open').click();
        await tv.getByRole('radio', { name: lang, exact: true }).click();
        await tv.getByTestId('settings-close').click();
        await stopPageClock(tv);
        await tv.getByTestId('start-game').click();
        await tv.getByTestId('intro-step-4').click();
        const scene = tv.getByTestId('intro-scene-steal');

        for (const size of [
          { width: 1440, height: 810 },
          { width: 1280, height: 720 },
        ]) {
          await tv.setViewportSize(size);
          const steps = await tv.getByTestId('intro').getByRole('list').boundingBox();
          const card = await scene.getByText('Obywatel G.C.').locator('..').boundingBox();
          const player = await scene.getByText(wrong, { exact: true }).boundingBox();
          const title = await scene.getByRole('heading').boundingBox();

          if (!steps || !card || !player || !title) {
            throw new Error('the scene is not laid out');
          }

          expect(card.y, `under the steps at ${size.width}`).toBeGreaterThan(steps.y + steps.height);
          expect(title.y - (player.y + player.height), `title under the players at ${size.width}`).toBeGreaterThan(24);
        }
      },
    );
  }
});
