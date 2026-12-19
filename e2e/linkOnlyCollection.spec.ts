import { fakeTrack } from '../src/server/music/fakeMusic';
import { expect, test } from './support';

test.use({ collections: 'link-only' });

test(
  'a collection with only Spotify links shows a loading screen after "Start gry", and the reveal shows the title from Spotify',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const joinedPlayers = { Kasia: await party.joinByApi('Kasia'), Ola: await party.joinByApi('Ola') };
    await tv.getByTestId('spotify-connect').click();
    await expect(tv.getByTestId('spotify-state')).toHaveText('Spotify');
    const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
    await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
    await picked;
    await expect(tv.getByTestId('collections-summary')).toHaveText('1 kolekcja · 8 piosenek');

    await tv.getByTestId('start-game').click();
    await tv.getByTestId('intro-skip').click();
    await expect(tv.getByTestId('deck-loading-count')).toHaveText('0 z 5');
    await party.releaseSongs();
    await expect(tv.getByTestId('tv-game')).toBeVisible();
    await expect(tv.getByTestId('deck-loading')).toHaveCount(0);

    const turn = (await (await tv.request.get('/__e2e/turn-card')).json()) as { spotifyId: string; order: string[] };
    const active = joinedPlayers[turn.order[0] as keyof typeof joinedPlayers];
    const giveAnswer = await tv.request.post('/api/player/answer', {
      headers: { 'X-Player-Key': active.playerKey },
      data: { position: 0, title: '', artist: '' },
    });
    expect(giveAnswer.ok()).toBe(true);
    await expect(tv.getByTestId('reveal-title')).toHaveText(fakeTrack(turn.spotifyId).title);
  },
);
