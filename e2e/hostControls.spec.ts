import type { Page } from '@playwright/test';
import { expect, test } from './support';
import { activePhones, playTurn, setUpTable } from './table';

/**
 * Sends a lock-in with the seat token of a phone, as a phone that ignores the disabled button would.
 * @param phone - The phone.
 * @returns the status and the error code of the answer.
 */
const forceLockIn = (phone: Page): Promise<[number, string]> =>
  phone.evaluate(async () => {
    const seat = JSON.parse(localStorage.getItem('music-party-seat') ?? '{}') as { token: string };
    const res = await fetch('/api/player/lock-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Player-Token': seat.token },
      body: JSON.stringify({ gap: 0 }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return [res.status, body.error ?? ''];
  });

/**
 * Types a name on a phone and joins a game that is already running (no lobby screen follows).
 * @param phone - Phone page on the join form.
 * @param name - Player name.
 */
const joinLate = async (phone: Page, name: string): Promise<void> => {
  await phone.getByTestId('name-input').fill(name);
  await phone.getByTestId('join-button').click();
  await expect(phone.getByTestId('phone-game')).toBeVisible();
};

/**
 * Opens the "Gracze" window of the host.
 * @param host - Host page.
 */
const openPlayers = async (host: Page): Promise<void> => {
  await host.getByTestId('players-open').click();
  await expect(host.getByTestId('players-dialog')).toBeVisible();
};

/**
 * Removes a player through the "Gracze" window and its confirmation.
 * @param host - Host page.
 * @param name - Player name.
 */
const removeByHost = async (host: Page, name: string): Promise<void> => {
  await openPlayers(host);
  await host.getByTestId('dialog-player').filter({ hasText: name }).getByTestId('remove-player').click();
  await expect(host.getByTestId('confirm-dialog')).toContainText(`Usunąć gracza ${name}?`);
  await host.getByTestId('confirm-yes').click();
  // A removal that went through closes the "Gracze" window too
  await expect(host.getByTestId('confirm-dialog')).toBeHidden();
  await expect(host.getByTestId('players-dialog')).toBeHidden();
};

test('a reload keeps the picked gap and the typed answer of the turn', { tag: '@flow' }, async ({ page, party }) => {
  const { host, phones } = await setUpTable(party, page);
  await host.getByTestId('start-game').click();
  const { active } = await activePhones(host, phones);
  await active.getByTestId('gap-1').click();
  await active.getByTestId('answer-title').fill('Moja piosenka');
  await active.getByTestId('answer-artist').fill('Ktoś');

  await active.reload();

  await expect(active.getByTestId('gap-1')).toHaveAttribute('aria-checked', 'true');
  await expect(active.getByTestId('answer-title')).toHaveValue('Moja piosenka');
  await expect(active.getByTestId('answer-artist')).toHaveValue('Ktoś');
});

test(
  'a paused game stops the phones and shows "Pauza" everywhere, and resumes',
  { tag: '@flow' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await host.getByTestId('start-game').click();
    const { active, other } = await activePhones(host, phones);
    await active.getByTestId('gap-0').click();

    await host.getByTestId('pause-toggle').click();

    await expect(host.getByTestId('paused-banner')).toContainText('Pauza');
    await expect(active.getByTestId('phone-paused')).toBeVisible();
    await expect(other.getByTestId('phone-paused')).toBeVisible();
    await expect(active.getByTestId('lock-in')).toBeDisabled();
    await expect(active.getByTestId('gap-1')).toBeDisabled();
    await expect(active.getByTestId('answer-title')).toBeDisabled();
    await expect(active.getByTestId('answer-artist')).toBeDisabled();
    await expect(host.getByTestId('pause-toggle')).toHaveText('Wznów');
    await expect(host.getByTestId('next-turn')).toBeDisabled();
    // A phone that sends the lock-in anyway is refused by the server
    expect(await forceLockIn(active)).toEqual([400, 'paused']);
    await expect(host.getByTestId('turn-state')).toHaveText('Wybiera lukę na telefonie…');

    await host.getByTestId('pause-toggle').click();

    await expect(host.getByTestId('paused-banner')).toBeHidden();
    await expect(active.getByTestId('phone-paused')).toBeHidden();
    await active.getByTestId('lock-in').click();
    await active.getByTestId('lock-in').click();
    await expect(host.getByTestId('reveal')).toBeVisible();
  },
);

test(
  'the host ends the turn of a slow player: the card is out, the TV shows the song, nobody wins a token',
  { tag: '@flow' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await host.getByTestId('start-game').click();
    const { name, active, otherName, other } = await activePhones(host, phones);

    await host.getByTestId('end-turn').click();
    await expect(host.getByTestId('confirm-dialog')).toContainText(`Zakończyć turę ${name}? Karta odpada.`);
    await host.getByTestId('confirm-no').click();
    await expect(host.getByTestId('confirm-dialog')).toBeHidden();
    await expect(host.getByTestId('turn-state')).toBeVisible();

    await host.getByTestId('end-turn').click();
    await host.getByTestId('confirm-yes').click();

    await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'ended');
    await expect(host.getByTestId('reveal-outcome')).toHaveText('tura zakończona');
    await expect(host.getByTestId('reveal-title')).not.toBeEmpty();
    await expect(active.getByTestId('phone-result')).toHaveAttribute('data-outcome', 'ended');
    await expect(active.getByTestId('phone-result')).toContainText('Tura zakończona');
    await expect(other.getByTestId('phone-result')).toContainText(name);
    await expect(host.getByTestId('end-turn')).toBeHidden();
    await host.getByTestId('players-open').click();
    await expect(host.getByTestId('play-for-open')).toBeHidden();
    await host.getByTestId('players-close').click();

    await host.getByTestId('next-turn').click();

    await expect(host.getByTestId('active-player')).toHaveText(otherName);
    await expect(host.getByTestId('tv-card-count')).toHaveText(['1', '1']);
  },
);

test(
  'the host plays a turn for a player without a phone and the answer check still gives a token',
  { tag: '@flow' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await host.getByTestId('players-open').click();
    await host.getByTestId('add-player-name').fill('Babcia');
    await host.getByTestId('add-player').click();
    await expect(host.getByTestId('dialog-player').filter({ hasText: 'Babcia' })).toContainText('bez telefonu');
    await host.getByTestId('add-player-name').fill('babcia');
    await host.getByTestId('add-player').click();
    await expect(host.getByTestId('add-player-problem')).toBeVisible();
    await host.getByTestId('players-close').click();
    await host.getByTestId('start-game').click();

    // End the turns of the phones until Babcia has hers
    for (let turn = 0; turn < 2 && (await host.getByTestId('active-player').textContent()) !== 'Babcia'; turn += 1) {
      await host.getByTestId('end-turn').click();
      await host.getByTestId('confirm-yes').click();
      await host.getByTestId('next-turn').click();
    }
    await expect(host.getByTestId('active-player')).toHaveText('Babcia');
    await expect(host.getByTestId('turn-state')).toHaveText('Host wybiera lukę za gracza…');
    const card = (await (await page.request.get('/__e2e/turn-card')).json()) as { title: string; artist: string };

    await host.getByTestId('players-open').click();
    await host.getByTestId('play-for-open').click();
    await expect(host.getByTestId('play-for-dialog')).toContainText('Zagraj za gracza: Babcia');
    await expect(host.getByTestId('play-for-submit')).toBeDisabled();
    await host.getByTestId('play-for-gap-1').click();
    await host.getByTestId('play-for-title').fill(card.title);
    await host.getByTestId('play-for-artist').fill(card.artist);
    await host.getByTestId('play-for-submit').click();

    await expect(host.getByTestId('reveal')).toBeVisible();
    await expect(host.getByTestId('reveal-answer')).toHaveAttribute('data-correct', 'true');
    await expect(host.getByTestId('reveal-token-won')).toBeVisible();
    const babcia = host.getByTestId('reveal-outcome');
    await expect(babcia).toBeVisible();
    for (const phone of Object.values(phones)) await expect(phone.getByTestId('phone-result')).toContainText('Babcia');
  },
);

test(
  'the host removes a player: they leave the TV and the order, and their phone says so',
  { tag: '@flow' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await host.getByTestId('start-game').click();
    const { name, active, otherName, other } = await activePhones(host, phones);

    await removeByHost(host, name);

    await expect(active.getByTestId('phone-removed')).toContainText('Zostałeś usunięty z gry');
    await expect(host.getByTestId('tv-player')).toHaveCount(1);
    // It was the removed player's turn: the other one plays at once
    await expect(host.getByTestId('active-player')).toHaveText(otherName);
    await expect(other.getByTestId('my-turn')).toBeVisible();
    await active.setViewportSize({ width: 320, height: 700 });
    expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    // The removed phone keeps the message after a reload, until its owner joins again
    await active.reload();
    await expect(active.getByTestId('phone-removed')).toBeVisible();

    await active.getByTestId('rejoin').click();
    await joinLate(active, name);

    // A new join during the game is a late player
    await expect(active.getByTestId('late-banner')).toBeVisible();
    await expect(host.getByTestId('tv-player')).toHaveCount(2);
    await expect(host.getByTestId('tv-pending')).toHaveCount(1);
  },
);

test(
  'a phone joins during the game: card and 2 tokens at once, its first turn comes in the next round',
  { tag: '@flow' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await host.getByTestId('start-game').click();
    const tomek = await party.openPhone();

    await joinLate(tomek, 'Tomek');

    await expect(tomek.getByTestId('late-banner')).toContainText('Gramy od następnej rundy');
    await expect(tomek.getByTestId('tokens-value')).toHaveText('2 / 5');
    await expect(tomek.getByTestId('cards-value')).toHaveText('1 / 10');
    await expect(tomek.getByTestId('lock-in')).toBeHidden();
    await expect(host.getByTestId('tv-player')).toHaveCount(3);
    await expect(host.getByTestId('tv-pending')).toHaveText('od następnej rundy');

    const all = { ...phones, Tomek: tomek };
    const first = await playTurn(host, all);
    const second = await playTurn(host, all);
    expect(first).not.toBe(second);
    // Round 2 starts with the same two players; Tomek is last
    await expect(host.getByTestId('round')).toHaveText('Runda 2');
    await expect(host.getByTestId('tv-pending')).toHaveCount(0);
    await expect(host.getByTestId('active-player')).toHaveText(first);
    expect(await playTurn(host, all)).toBe(first);
    expect(await playTurn(host, all)).toBe(second);

    await expect(host.getByTestId('active-player')).toHaveText('Tomek');
    await expect(tomek.getByTestId('my-turn')).toBeVisible();
  },
);
