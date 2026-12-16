import { fakeTrack } from '../src/server/music/fakeMusic';
import { expect, test } from './support';

test.use({ decks: 'link-only' });

test(
  'a deck with only Spotify links shows a loading screen after "Start gry", and the reveal shows the title from Spotify',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    const seats = { Kasia: await party.joinByApi('Kasia'), Ola: await party.joinByApi('Ola') };
    await host.getByTestId('spotify-connect').click();
    await expect(host.getByTestId('spotify-state')).toHaveText('Spotify');
    const picked = host.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
    await host.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
    await picked;
    await expect(host.getByTestId('decks-summary')).toHaveText('1 talia · 8 piosenek');

    await host.getByTestId('start-game').click();
    await host.getByTestId('intro-skip').click();
    // 2 start cards, the first turn card and 2 cards ahead; the fake Spotify holds every answer until the release
    await expect(host.getByTestId('deck-loading-count')).toHaveText('0 z 5');
    await party.releaseTracks();
    await expect(host.getByTestId('host-game')).toBeVisible();
    await expect(host.getByTestId('deck-loading')).toHaveCount(0);

    const turn = (await (await host.request.get('/__e2e/turn-card')).json()) as { trackId: string; order: string[] };
    const active = seats[turn.order[0] as keyof typeof seats];
    const lockIn = await host.request.post('/api/player/lock-in', {
      headers: { 'X-Player-Token': active.token },
      data: { gap: 0, title: '', artist: '' },
    });
    expect(lockIn.ok()).toBe(true);
    await expect(host.getByTestId('reveal-title')).toHaveText(fakeTrack(turn.trackId).title);
  },
);
