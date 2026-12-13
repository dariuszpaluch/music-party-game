// The simulated party, part 1: three phones and a host play the start of a game - the join link, the lobby, a right
// answer, an undo, a skip, a steal and a phone that loses Wi-Fi. Parts 2 and 3 are `party-steal.spec.ts` and
// `party-end.spec.ts`; together they are one whole party (one test would run too long). The deck and the
// turn order are fixed by a seed, so the script knows who plays when. The real-device party (Sonos, Spotify, real
// phones) is the owner's check; these tests prove the flow and that no screen gets the song before the reveal.

import {
  expectHidden,
  gapsFor,
  lockIn,
  loseWifi,
  openParty,
  PARTY_SEED,
  prepare,
  RECONNECT,
  turnInfo,
} from './partyTable';
import { expect, myTimelineYears, OPEN_STEAL_MS, test } from './support';

test.use({ seed: PARTY_SEED, covers: true, stealMs: 0 });

test(
  'the start of a party: the join link, Wi-Fi loss, an undo, a skip and a steal',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones, received, order, shown, checkHidden, waitFor, next } = await openParty(party, page);
    const [first, second, third] = order;

    // Turn 1 - the first player: the host pauses and resumes, looks at the players; a phone loses Wi-Fi; the right
    // answer wins a token; the host takes the lock-in back and the player locks in again
    const p1 = await waitFor(first);
    const sleeper = phones[third];
    let card = await turnInfo(page);
    const gap1 = (await gapsFor(p1, card.year)).right[0];
    await prepare(p1, gap1, card);
    await host.getByTestId('pause-toggle').click();
    await expect(host.getByTestId('paused-banner')).toContainText('Pauza');
    await expect(sleeper.getByTestId('phone-paused')).toBeVisible();
    await host.getByTestId('pause-toggle').click();
    await expect(sleeper.getByTestId('phone-paused')).toBeHidden();
    await host.getByTestId('game-settings-open').click();
    await host.getByTestId('settings-players').click();
    await expect(host.getByTestId('dialog-player')).toHaveCount(3);
    await host.getByTestId('players-close').click();
    await host.getByTestId('settings-close').click();

    await expect(sleeper.getByRole('img', { name: '2 z 5 żetonów' })).toBeVisible();
    const viewsBefore = received[third].length;
    await loseWifi(party, sleeper);
    await checkHidden();
    await lockIn(p1);
    await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
    await expect(p1.getByTestId('tokens-value')).toHaveText('3 / 5');
    await sleeper.context().setOffline(false);
    // The phone that was offline catches up: its seat, tokens and timeline are the same, and the result is there
    await expect(sleeper.getByTestId('phone-result')).toContainText(first, RECONNECT);
    await expect(sleeper.getByTestId('name-input')).toHaveCount(0);
    await expect(sleeper.getByTestId('phone-game')).toBeVisible();
    await expect(sleeper.getByRole('img', { name: '2 z 5 żetonów' })).toBeVisible();
    expect(await myTimelineYears(sleeper)).toHaveLength(1);
    expect(received[third].length).toBeGreaterThan(viewsBefore);

    await host.getByTestId('undo').click();
    await expect(host.getByTestId('confirm-dialog')).toContainText(`Cofnąć: zablokowanie luki (${first})?`);
    await host.getByTestId('confirm-yes').click();
    await expect(p1.getByTestId('my-turn')).toBeVisible();
    await expect(host.getByTestId('tv-player').getByRole('img', { name: '2 z 5 żetonów' })).toHaveCount(3);
    await prepare(p1, gap1, card);
    await lockIn(p1);
    await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
    await expect(p1.getByTestId('tokens-value')).toHaveText('3 / 5');
    await expect(p1.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(2);
    await next(card);
    // The check bites: the song of turn 1 is on every screen now, so the same check must fail for it
    expect(() => expectHidden(card, `/__e2e/cover/${card.trackId}.jpg`, [], received)).toThrow();

    // Turn 2 - the second player: skip, a phone that loses Wi-Fi on its own turn and reloads, a wrong gap with a wrong
    // answer; the first player steals the right gap; the host accepts the answer
    await party.setStealMs(OPEN_STEAL_MS);
    const p2 = await waitFor(second);
    const { cover: skippedCover, ...skipped } = await turnInfo(page);
    await p2.getByTestId('skip').click();
    await p2.getByTestId('spend-yes').click();
    await expect(host.getByTestId('tv-player').getByRole('img', { name: '1 z 5 żetonów' })).toHaveCount(1);
    await expect.poll(async () => (await turnInfo(page)).trackId).not.toBe(skipped.trackId);
    card = await turnInfo(page);
    const gaps2 = await gapsFor(p2, card.year);
    // The seed gives a song with a different year than the start card of this player
    expect(gaps2.right).toHaveLength(1);
    expect(gaps2.wrong).toHaveLength(1);
    await prepare(p2, gaps2.wrong[0], { title: 'Nie wiem', artist: 'Nikt' });
    await loseWifi(party, p2);
    await p2.context().setOffline(false);
    await p2.reload();
    await expect(p2.getByTestId('my-turn')).toBeVisible(RECONNECT);
    await expect(p2.getByTestId('skip')).toBeEnabled();
    await expect(host.getByTestId('tv-player').getByRole('img', { name: '1 z 5 żetonów' })).toHaveCount(1);
    await expect(p2.getByTestId(`gap-${gaps2.wrong[0]}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(p2.getByTestId('answer-title')).toHaveValue('Nie wiem');
    await expect(host.getByTestId('active-player')).toHaveText(second);
    await checkHidden();
    expectHidden(skipped, skippedCover, shown, received);
    await lockIn(p2);

    const thief = phones[first];
    await expect(host.getByTestId('steal-countdown')).toBeVisible();
    await thief.getByTestId('steal-button').click();
    await thief.getByTestId(`steal-gap-${gaps2.right[0]}`).click();
    await thief.getByTestId('steal-confirm').click();
    await expect(thief.getByTestId('steal-done')).toBeVisible();
    await expect(thief.getByRole('img', { name: '2 z 5 żetonów' })).toBeVisible();
    await checkHidden();
    await party.endStealWindow();
    await expect(host.getByTestId('reveal')).toBeVisible();
    await expect(host.getByTestId('reveal-steal-title')).toHaveText(first);
    await expect(host.getByTestId('reveal-steal').getByRole('img', { name: 'KRADNIE!' })).toBeVisible();
    await expect(thief.getByTestId('phone-steal-result')).toContainText('Kradzież udana!');
    expect(await myTimelineYears(thief)).toHaveLength(3);
    await expect(host.getByTestId('verdict-give')).toHaveText('+1 żeton');
    await host.getByTestId('verdict-give').click();
    await expect(p2.getByTestId('tokens-value')).toHaveText('2 / 5');
    await next(card);
    // The skipped song was never played for anyone: it is on no screen even now
    const everything = Object.values(received).flat().join('\n');
    expect(everything).not.toContain(skipped.trackId);
    expect(everything).not.toContain(JSON.stringify(skipped.title).slice(1, -1));
    await waitFor(third);
  },
);
