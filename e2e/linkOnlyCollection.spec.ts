import { fakeTrack } from '../src/server/music/fakeMusic';
import { expect, test } from './support';

test.use({ collections: 'link-only' });

test(
  'a collection with only Spotify links shows a loading screen after "Start gry", and the reveal shows the title from Spotify',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    const joinedPlayers = { Kasia: await party.joinByApi('Kasia'), Ola: await party.joinByApi('Ola') };
    await host.getByTestId('spotify-connect').click();
    await expect(host.getByTestId('spotify-state')).toHaveText('Spotify');
    const picked = host.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
    await host.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
    await picked;
    await expect(host.getByTestId('collections-summary')).toHaveText('1 kolekcja · 8 piosenek');

    await host.getByTestId('start-game').click();
    await host.getByTestId('intro-skip').click();
    await expect(host.getByTestId('deck-loading-count')).toHaveText('0 z 5');
    await party.releaseSongs();
    await expect(host.getByTestId('host-game')).toBeVisible();
    await expect(host.getByTestId('deck-loading')).toHaveCount(0);

    const turn = (await (await host.request.get('/__e2e/turn-card')).json()) as { spotifyId: string; order: string[] };
    const active = joinedPlayers[turn.order[0] as keyof typeof joinedPlayers];
    const giveAnswer = await host.request.post('/api/player/answer', {
      headers: { 'X-Player-Key': active.playerKey },
      data: { position: 0, title: '', artist: '' },
    });
    expect(giveAnswer.ok()).toBe(true);
    await expect(host.getByTestId('reveal-title')).toHaveText(fakeTrack(turn.spotifyId).title);
  },
);
