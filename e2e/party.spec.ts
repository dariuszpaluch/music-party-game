import {
  expectHidden,
  positionsFor,
  giveAnswer,
  loseWifi,
  openParty,
  PARTY_SEED,
  prepare,
  RECONNECT,
  turnInfo,
} from './partyTable';
import { expect, expectTokens, myTimelineYears, OPEN_STEAL_MS, test, answerStep } from './support';

test.use({ seed: PARTY_SEED, covers: true, stealMs: 0 });

test(
  'the start of a party: the join link, Wi-Fi loss, an undo, a skip and a steal',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones, received, order, shown, checkHidden, waitFor, next } = await openParty(party, page);
    const [first, second, third] = order;

    const p1 = await waitFor(first);
    const sleeper = phones[third];
    let card = await turnInfo(page);
    const position1 = (await positionsFor(p1, card.year)).right[0];
    await prepare(p1, position1, card);
    await tv.getByTestId('pause-toggle').click();
    await expect(tv.getByTestId('paused-cover')).toContainText('Pauza');
    await expect(sleeper.getByTestId('phone-paused')).toBeVisible();
    await tv.getByTestId('pause-toggle').click();
    await expect(sleeper.getByTestId('phone-paused')).toBeHidden();
    await tv.getByTestId('game-settings-open').click();
    await tv.getByTestId('settings-players').click();
    await expect(tv.getByTestId('dialog-player')).toHaveCount(3);
    await tv.getByTestId('players-close').click();
    await tv.getByTestId('settings-close').click();

    await expectTokens(sleeper, 2);
    const viewsBefore = received[third].length;
    await loseWifi(party, sleeper);
    await checkHidden();
    await giveAnswer(p1);
    await expect(tv.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
    await expectTokens(p1, 3);
    await sleeper.context().setOffline(false);
    await expect(sleeper.getByTestId('phone-result')).toContainText(first, RECONNECT);
    await expect(sleeper.getByTestId('name-input')).toHaveCount(0);
    await expect(sleeper.getByTestId('phone-game')).toBeVisible();
    await expectTokens(sleeper, 2);
    expect(await myTimelineYears(sleeper)).toHaveLength(1);
    expect(received[third].length).toBeGreaterThan(viewsBefore);

    await tv.getByTestId('undo').click();
    await expect(tv.getByTestId('confirm-dialog')).toContainText(`Cofnąć: odpowiedź (${first})?`);
    await tv.getByTestId('confirm-yes').click();
    await expect(answerStep(p1)).toBeVisible();
    await expect(tv.getByTestId('tv-player').getByRole('img', { name: '2 z 5 żetonów' })).toHaveCount(3);
    await prepare(p1, position1, card);
    await giveAnswer(p1);
    await expect(tv.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
    await expectTokens(p1, 3);
    expect(await myTimelineYears(p1)).toHaveLength(2);
    await next(card);
    expect(() => expectHidden(card, `/__e2e/cover/${card.spotifyId}.jpg`, [], received)).toThrow();

    await party.setStealMs(OPEN_STEAL_MS);
    const p2 = await waitFor(second);
    const { cover: skippedCover, ...skipped } = await turnInfo(page);
    await p2.getByTestId('skip').click();
    await p2.getByTestId('ask-yes').click();
    await expect(tv.getByTestId('tv-player').getByRole('img', { name: '1 z 5 żetonów' })).toHaveCount(1);
    await expect.poll(async () => (await turnInfo(page)).spotifyId).not.toBe(skipped.spotifyId);
    card = await turnInfo(page);
    const positions2 = await positionsFor(p2, card.year);
    expect(positions2.right).toHaveLength(1);
    expect(positions2.wrong).toHaveLength(1);
    await prepare(p2, positions2.wrong[0], { title: 'Nie wiem', artist: 'Nikt' });
    await loseWifi(party, p2);
    await p2.context().setOffline(false);
    await p2.reload();
    await expect(answerStep(p2)).toBeVisible(RECONNECT);
    await expect(tv.getByTestId('tv-player').getByRole('img', { name: '1 z 5 żetonów' })).toHaveCount(1);
    await expect(p2.getByTestId('answer-title')).toHaveValue('Nie wiem');
    await expect(tv.getByTestId('active-player')).toHaveText(second);
    await checkHidden();
    expectHidden(skipped, skippedCover, shown, received);
    await giveAnswer(p2);

    const thief = phones[first];
    await expect(tv.getByTestId('steal-countdown')).toBeVisible();
    await thief.getByTestId('steal-button').click();
    await thief.getByTestId(`steal-position-${positions2.right[0]}`).click();
    await thief.getByTestId('steal-confirm').click();
    await expectTokens(thief, 2);
    const steal = tv.getByTestId('steal-position');
    await expect(steal).toHaveAttribute('data-state', 'confirmed');
    await party.endStealWindow();
    await expect(tv.getByTestId('reveal')).toBeVisible();
    await expect(steal).toHaveAttribute('data-state', 'won');
    await expect(steal).toContainText(first);
    await expect(thief.getByTestId('phone-steal-result')).toHaveAttribute('data-won', 'true');
    expect(await myTimelineYears(thief)).toHaveLength(3);
    await expect(tv.getByTestId('verdict-give')).toHaveText('+1 żeton');
    await tv.getByTestId('verdict-give').click();
    await expectTokens(p2, 2);
    await next(card);
    const everything = Object.values(received).flat().join('\n');
    expect(everything).not.toContain(skipped.spotifyId);
    expect(everything).not.toContain(JSON.stringify(skipped.title).slice(1, -1));
    await waitFor(third);
  },
);
