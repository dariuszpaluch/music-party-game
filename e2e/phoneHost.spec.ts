import type { Page } from '@playwright/test';

import { expect, expectTokens, knowTitle, startGame, test } from './support';
import { activePhones, setUpTable } from './table';

const turnCard = async (page: Page): Promise<{ title: string; artist: string; year: number }> =>
  (await (await page.request.get('/__e2e/turn-card')).json()) as { title: string; artist: string; year: number };

const sayAnswer = async (phone: Page): Promise<void> => {
  await phone.getByTestId('position-0').click();
  await phone.getByTestId('confirm-selection').click();
  await knowTitle(phone);
  await phone.getByTestId('give-answer').click();
};

test(
  'the Phone host gives the Verdict on the phone, for another player and in their own Turn',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    expect((await page.request.post('/api/host/game/settings', { data: { answerMode: 'voice' } })).status()).toBe(204);
    await startGame(tv);
    const { name, active, otherName, other: phoneHost } = await activePhones(tv, phones);

    await tv.getByTestId('game-settings-open').click();
    await expect(tv.getByTestId('phone-host')).toHaveValue('');
    await tv.getByTestId('phone-host').selectOption({ label: otherName });
    await tv.getByTestId('settings-close').click();

    const firstCard = await turnCard(page);
    await sayAnswer(active);

    const verdict = phoneHost.getByTestId('phone-verdict');
    await expect(verdict).toContainText(`Odpowiedź: ${name}`);
    await expect(phoneHost.getByTestId('phone-verdict-right-answer')).toContainText(firstCard.title);
    await expect(active.getByTestId('phone-verdict')).toHaveCount(0);
    await expect(tv.getByTestId('verdict-give')).toBeVisible();

    await phoneHost.getByTestId('phone-verdict-give').click();

    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'given');
    await expect(tv.getByTestId('verdict-give')).toHaveCount(0);
    await expect(verdict).toHaveCount(0);
    await expectTokens(active, 3);

    await tv.getByTestId('next-turn').click();
    await expect(tv.getByTestId('active-player')).toHaveText(otherName);
    const ownCard = await turnCard(page);
    await sayAnswer(phoneHost);

    await expect(verdict).toContainText('Twoja odpowiedź');
    await expect(verdict).not.toContainText(/łaś|łeś/);
    await expect(phoneHost.getByTestId('phone-verdict-right-answer')).toContainText(ownCard.title);
    await phoneHost.getByTestId('phone-verdict-no').click();

    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'none');
    await expect(verdict).toHaveCount(0);
    await expectTokens(phoneHost, 2);

    await phoneHost.getByTestId('host-sheet-open').click();
    await phoneHost.getByTestId('host-sheet-accept').click();
    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'given');
    await expect(phoneHost.getByTestId('host-sheet')).toHaveCount(0);
    await expectTokens(phoneHost, 3);
  },
);

test(
  'the Phone host pauses, resumes and presses Next in the Host sheet',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    expect((await page.request.post('/api/host/game/settings', { data: { answerMode: 'voice' } })).status()).toBe(204);
    await startGame(tv);
    const { active, otherName, other: phoneHost } = await activePhones(tv, phones);
    await expect(phoneHost.getByTestId('host-sheet-open')).toHaveCount(0);
    await tv.getByTestId('game-settings-open').click();
    await tv.getByTestId('phone-host').selectOption({ label: otherName });
    await tv.getByTestId('settings-close').click();
    await expect(active.getByTestId('host-sheet-open')).toHaveCount(0);
    const sheet = phoneHost.getByTestId('host-sheet');

    await phoneHost.getByTestId('host-sheet-open').click();
    expect(await sheet.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)).toBe(0);
    await sheet.getByTestId('pause-toggle').click();

    await expect(sheet).toHaveCount(0);
    await expect(tv.getByTestId('paused-cover')).toBeVisible();
    await expect(active.getByTestId('phone-paused')).toBeVisible();

    await phoneHost.getByTestId('host-sheet-open').click();
    await expect(sheet.getByTestId('next-turn')).toBeDisabled();
    await sheet.getByTestId('pause-toggle').click();

    await expect(tv.getByTestId('paused-cover')).toHaveCount(0);
    await sayAnswer(active);
    await phoneHost.getByTestId('host-sheet-open').click();
    await sheet.getByTestId('next-turn').click();

    await expect(sheet).toHaveCount(0);
    await expect(tv.getByTestId('active-player')).toHaveText(otherName);
  },
);

test(
  'the Phone host omits the song for free in every step of their own Turn, also with no Token left',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page, true);
    expect((await page.request.post('/api/host/game/settings', { data: { answerMode: 'voice' } })).status()).toBe(204);
    await startGame(tv);
    const { name, active: phoneHost } = await activePhones(tv, phones);
    await tv.getByTestId('game-settings-open').click();
    await tv.getByTestId('phone-host').selectOption({ label: name });
    await tv.getByTestId('settings-close').click();
    const screen = phoneHost.getByTestId('phone-game');

    const omitSong = async (): Promise<void> => {
      const { title } = await turnCard(page);
      await phoneHost.getByTestId('host-sheet-open').click();
      await phoneHost.getByTestId('omit-song').click();
      await expect(phoneHost.getByTestId('host-sheet')).toHaveCount(0);
      await expect.poll(async () => (await turnCard(page)).title).not.toBe(title);
      await expect(screen).toHaveAttribute('data-screen', 'selection');
      await expect(tv.getByTestId('active-player')).toHaveText(name);
    };

    for (const tokens of [1, 0]) {
      await phoneHost.getByTestId('skip').click();
      await phoneHost.getByTestId('ask-yes').click();
      await expectTokens(phoneHost, tokens);
    }

    await expect(phoneHost.getByTestId('skip')).toBeDisabled();
    await omitSong();

    await phoneHost.getByTestId('position-0').click();
    await phoneHost.getByTestId('confirm-selection').click();
    await expect(screen).toHaveAttribute('data-screen', 'ask');
    await omitSong();

    await phoneHost.getByTestId('position-0').click();
    await phoneHost.getByTestId('confirm-selection').click();
    await knowTitle(phoneHost);
    await expect(screen).toHaveAttribute('data-screen', 'say');
    await omitSong();

    await sayAnswer(phoneHost);
    await expect(phoneHost.getByTestId('phone-verdict')).toBeVisible();
    await omitSong();
    await expectTokens(phoneHost, 0);
  },
);

const loadedSheetFiles = (phone: Page): Promise<string[]> =>
  phone.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map(({ name }) => name)
      .filter((name) => name.includes('PhoneHostSheet')),
  );

test(
  'End game in the Settings of the phone keeps the Host sheet open in the Lobby, until a reload',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    await startGame(tv);
    const { active, otherName, other: phoneHost } = await activePhones(tv, phones);
    await tv.getByTestId('game-settings-open').click();
    await tv.getByTestId('phone-host').selectOption({ label: otherName });
    await tv.getByTestId('settings-close').click();
    const sheet = phoneHost.getByTestId('host-sheet');

    await phoneHost.getByTestId('host-sheet-open').click();
    await sheet.getByTestId('host-sheet-settings').click();
    await sheet.getByTestId('end-game').click();
    await sheet.getByTestId('confirm-yes').click();

    await expect(tv.getByTestId('player-count')).toBeVisible();
    await expect(phoneHost.getByTestId('phone-lobby')).toBeVisible();
    await expect(sheet.getByTestId('next-turn')).toHaveCount(0);
    await sheet.getByTestId('host-sheet-players').click();
    await expect(sheet.getByTestId('dialog-player')).toHaveCount(2);
    await expect(active.getByTestId('phone-lobby')).toBeVisible();
    expect(await loadedSheetFiles(phoneHost)).not.toEqual([]);
    expect(await loadedSheetFiles(active)).toEqual([]);

    await phoneHost.reload();
    await expect(phoneHost.getByTestId('host-sheet-open')).toBeVisible();
    await expect(sheet).toHaveCount(0);
  },
);
