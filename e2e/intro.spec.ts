import { expect, startGame, test } from './support';
import { setUpTable } from './table';

test(
  '"Start gry" plays the intro first; the game starts when it is skipped, and a reload in the game shows no intro',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host } = await setUpTable(party, page);

    await host.getByTestId('start-game').click();
    await expect(host.getByTestId('intro')).toBeVisible();
    await expect(host.getByTestId('intro-scene-listen')).toContainText('Masz 60 s');
    await expect(host.getByTestId('intro-scene-win')).toContainText('zdobywa złotą płytę!');
    // Nothing runs behind the intro: the first turn starts after it
    await expect(host.getByTestId('host-game')).toBeHidden();

    await host.getByTestId('intro-go').click();
    await expect(host.getByTestId('intro')).toBeHidden();
    await expect(host.getByTestId('host-game')).toBeVisible();

    await host.reload();
    await expect(host.getByTestId('host-game')).toBeVisible();
    await expect(host.getByTestId('intro')).toBeHidden();
  },
);

test.describe('with motion', () => {
  // The host screen asks for reduced motion by default, and then the scenes have no animation delay
  test.use({ motion: true });

  test(
    'a click on a step of the intro shows its scene, and the loop runs on from there',
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const { host } = await setUpTable(party, page);
      await host.getByTestId('start-game').click();
      // Scene i shows (i - clicked step) * 5 s from now: the clicked one at once, the earlier ones later in the loop
      const delay = (id: string) =>
        host.getByTestId(`intro-scene-${id}`).evaluate((scene) => getComputedStyle(scene).animationDelay);

      await host.getByTestId('intro-step-3').click();
      expect(await delay('steal')).toBe('0s');
      expect(await delay('trade')).toBe('5s');
      expect(await delay('listen')).toBe('-15s');

      await host.getByTestId('intro-step-0').click();
      expect(await delay('listen')).toBe('0s');
      expect(await delay('steal')).toBe('15s');
    },
  );
});

test('the rules open on the TV from the info icon, with the animation and back to the game', async ({
  page,
  party,
}) => {
  const { host } = await setUpTable(party, page);
  await startGame(host);

  await host.getByTestId('rules-open').click();
  const rules = host.getByTestId('rules-screen');
  await expect(rules).toContainText('Zasady gry');
  await expect(rules).toContainText('Masz 60 s na wskazanie luki');
  await expect(rules).toContainText('TAK: masz 10 s (na głos) lub 20 s (wpisywanie)');
  await expect(rules).toContainText('Wymiana');

  await host.getByTestId('rules-animation').click();
  await expect(host.getByTestId('intro')).toBeVisible();
  await host.getByTestId('intro-skip').click();
  await expect(rules).toBeVisible();

  await host.getByTestId('rules-close').click();
  await expect(rules).toBeHidden();
  await expect(host.getByTestId('host-game')).toBeVisible();
});

test('the rules open on the phone from the info icon, in English, and the back arrow returns', async ({
  page,
  party,
}) => {
  await setUpTable(party, page);

  await page.getByRole('radio', { name: 'EN', exact: true }).click();
  await page.getByTestId('rules-open').click();
  const rules = page.getByTestId('phone-rules');
  await expect(rules).toContainText('Rules');
  await expect(rules).toContainText('You have 60 s to pick the gap');
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.getByTestId('rules-back').click();
  await expect(rules).toBeHidden();
  await expect(page.getByTestId('phone-lobby')).toBeVisible();
});

test.describe('reduced motion', () => {
  test.use({ colorScheme: 'dark', reducedMotion: 'reduce' });

  test('the intro shows one still scene and the steps switch it', async ({ page, party }) => {
    const { host } = await setUpTable(party, page);
    await host.emulateMedia({ reducedMotion: 'reduce' });
    await host.getByTestId('start-game').click();

    await expect(host.getByTestId('intro-scene-listen')).toBeVisible();
    await expect(host.getByTestId('intro-scene-steal')).toBeHidden();
    await host.getByTestId('intro-step-3').click();
    await expect(host.getByTestId('intro-scene-steal')).toBeVisible();
    await expect(host.getByTestId('intro-scene-listen')).toBeHidden();
  });
});
