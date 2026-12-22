# Music (Spotify and the speaker)

## What it does

- The app plays the songs through Spotify Connect on a speaker (for example Sonos). It needs a Spotify Premium account.
- The host logs in once ("Połącz" in the lobby alert), picks the speaker in the lobby and tests it. A speaker shows up in Spotify Connect only when a Spotify app is active on it.
- Two volumes (kv key `music`): the Reveal volume `revealVolume` (the most the speaker plays: the reveal, the test, "Ciszej" / "Głośniej") and the Quiet volume `quietVolume` (before the reveal, default 25, so people can talk). The steal window uses the Quiet volume. The reveal sets the Reveal volume, with no new play call.
- A song of a turn starts at the "Piosenka gra od" second (default 30), at the Quiet volume. Volume is set first, then the play (Spotify does not keep the order of calls sent together).
- **Background music** plays when no game runs: in the Lobby and on the end screen. It is a random Song of the picked Collections, without the Switched-off songs, from 0 s, at the Quiet volume. When it ends, the next random Song plays. It starts when a game ends (the last card, End game) and when the host picks a speaker while no game runs. When nothing plays, it also starts when the TV opens and when the host chooses the Collections. "Nothing plays" means: no Background music song plays or waits for the next one, and no preview or speaker test holds the speaker. Without a speaker, a picked Collection or a playable Song, the speaker is silent.
- The Background music plays only while at least one TV is open (a stream of `/api/host/events`). With no TV, no new song starts. 10 s after the last TV closes, the Background music stops and the speaker pauses. A Song of a Turn keeps playing when the TV closes.
- A preview of the Song list and the speaker test play over the Background music: no random Song starts while they play. It comes back when their song ends, or at once after "stop preview". Start ends the hold and plays the song of the first Turn instead, so the end of a short game plays the Background music at once.
- Covers come from Spotify oEmbed, asked by the server only after the reveal. The 300 px URL is swapped for the 640 px one so the TV is sharp. Only `https://i.scdn.co` and `https://*.spotifycdn.com` are allowed (also in the CSP `img-src`). Without an answer the reveal shows a placeholder.
- A song Spotify cannot play (`song-unavailable`) is swapped for the next card (see `turn.md`). The adapter maps a 404/403 of the play to it when `GET /v1/tracks/{id}?market=from_token` says 404 or `is_playable: false`. A failed check counts as playable.
- Other problems (offline speaker, expired login, no Premium, rate limit) keep the card. The host sees the text and "Spróbuj ponownie". A music failure never stops the game and is never an error answer: it is saved in the turn (`problem`).
- Without `SPOTIFY_CLIENT_ID` the app uses a fake speaker with made-up devices, so dev and tests need no Spotify.

## Design

The speaker picker and the test icon are on the TV, and the picker stays in the lobby side panel (it is needed before Start).

## Code

- `src/server/music/musicPlayer.ts` - `MusicBackend`. The real adapter (Authorization Code flow, `fetch`, no SDK) and the fake are in the same folder.
- `src/server/game/musicEffect.ts` and `turnEffects.ts` - `musicEffectsOf` chooses the music of each change from the state before and after it; `createTurnEffects` makes the speaker calls of each music effect.
- `src/server/music/backgroundMusic.ts` - `createBackgroundMusic`: the random choice, the wait for the next song, the hold of a preview or the speaker test, the start only when nothing plays (`startIfIdle`), and no new song with no TV (`canPlay`). `app.ts` stops it 10 s after the hub says the last TV left (`onLastTvLeft`). `turnEffects` creates it, so its speaker calls run in the queue of the music effects.

## Decisions and limits

- Login: `state` is single use and lasts 10 min. The redirect address must match the one in the Spotify app. In dev it is always `http://127.0.0.1:<port>/api/spotify/callback` (Spotify accepts `http` only for a loopback IP). In production the address is `MUSIC_PARTY_LOGIN_URL`, or `MUSIC_PARTY_PUBLIC_URL` when it is not set (the QR code always uses the public URL). Behind a proxy `req.protocol` is `http`, so the address is not guessed from it.
- Only the game state chooses the music: a new song (another Turn or Card) plays, a Turn that becomes revealed gets the Reveal volume, a Turn that is no longer revealed (an Undo) gets the Quiet volume, a game that ends (the end, End game) pauses and starts the Background music, a game with nobody left in the order pauses, and a Pause or resume of the game pauses or resumes the speaker. A song that comes back revealed (an Undo of "Następny") plays at the Reveal volume. The host's music commands (Replay song, "Spróbuj ponownie", "+15 s", the volumes) change no game state, so their routes call the speaker directly. A resume of a game that runs already changes no game state too, so its route resumes the speaker directly (it may be paused in the Spotify app).
- A change that leaves the music state as it was sends nothing to the speaker: a second Pause, or an Undo inside a revealed Turn (a Verdict, a Trade).
- Music effects run one after another. A fast "Następny" must not play the new song before the old reveal has set its volume. Every music result names its song, so a result that arrives after the turn moved on is dropped.
- The Background music knows when a song ends from the song length that the play gives (`MusicPlayer.play`). When Spotify does not give it (a failed length request, the fake speaker), a song counts as 3 minutes (`SONG_LENGTH_FALLBACK_MS`): a longer song is cut, after a shorter one Spotify plays its own queue for a while. A preview and the speaker test hold the speaker for their song length in the same way.
- A Background music song asks for the speaker in the queue of the music effects, and reads the game again before it plays. So a Start while it asks for the speaker plays only the song of the Turn. Its wait for the next song may end during a game: then it plays nothing and stops.
- A problem of the Background music (no speaker, Spotify not connected, a song Spotify cannot play) is silent: it is not a `problem` of a Turn and not an error answer. The next Song then waits for the next game end, speaker choice, stop of a preview, TV open or choice of the Collections.
- The Background music waits 10 s after the last TV closes, so a reload of the TV page does not change the song. A hidden TV tab still counts as an open TV.
- A Background music song that ends while no TV is open starts no next song, also inside the 10 s. The TV that opens again starts a new song.
- A server start does not start the Background music: a server that starts again at night must not play music to an empty home. It starts when the TV opens. A finished Spotify login needs no start of its own: the login sends the host back to the TV page, so the TV opens again.
- While the Background music plays, the Quiet volume slider changes the speaker volume. While a preview or the speaker test plays, the Reveal volume slider does.
- The pause is silent: no effect calls `play` or `setVolume` while the game is paused. The retry route refuses `paused`.
- The size swap of covers is not a documented Spotify API. If it stops working, drop it and keep 300 px.
- After a music effect asks for the speaker, it reads the game again and stops when the game is paused or the turn moved on (the host may have paused, or pressed "Następny", while the speaker was asked).
- The retry route plays the reveal again, not the song, when the turn is already revealed. A server restart between the saved reveal and its music would leave the volume at half and no cover.
- The adapter keeps its tokens in the kv key `spotify-auth`, never in a view. A request times out after 8 s: a Spotify that does not answer must not hold the game, because the TV waits for card data.
- A card data request (`MusicBackend.track`) gets one more try after a 429, a 5xx or a failed request, after 0.5 s or the `Retry-After` time (at most 3 s). Without it, a rate limit would drop every card as "not playable". A second failure throws `failed`. A 401 or 403 says nothing about the song either, so it is `failed`, not `null`.
- Spotify status to problem: 401 `token-invalid`, 403 `speaker-restricted` (`premium-required` when the reason is `PREMIUM_REQUIRED`: that is not the speaker's fault), 404 `speaker-offline`, 429 `rate-limited`. An answer of the wrong shape or an unreachable Spotify is `failed`, not a crash. A refused refresh token (400 or 401) means the host must log in again. A 401 on a call refreshes the token once and tries again. Calls that run at the same time share one refresh.
- When `play` fails with `speaker-offline` or `speaker-restricted`, a check of the song decides if the song is the cause (`song-unavailable`). A failed check counts as playable. A failed length request only hides the length on the TV.
- Spotify seeks only to an absolute position, so `seekBy` reads the position first (204 = nothing plays = `speaker-offline`). It stops 1 s before the end: at the very end Spotify skips to the next song of its own queue.
- A release date is `1985`, `1985-09` or `1985-09-16`: the year is its first four digits.
- Music problems are the host's to fix. The music and song routes answer them as 409 with the code, not as a server error.
- The test button sets the saved volume first, because Spotify does not order calls sent together. A speaker without volume support just plays. `TEST_TRACK_URI` is any playable song.
- A login `state` lives in memory: a server restart cancels a login in progress. `error=access_denied` (the host said no) comes without a code: the host goes back to the screen, still not connected. A real backend refuses the login without a public URL (`no-public-url`).
- Cover URLs: oEmbed gives `image-cdn-*.spotifycdn.com`; the CSP allows only `COVER_SOURCES`. `createCoverLookup` asks once per song, and `clear` drops the cache after a game.
- The fake backend (dev without keys, e2e, unit tests) has three problem speakers: `sonos-lazienka` (listed, but every command fails: asleep), `garaz-locked` (restricted) and `echo-taras` (no volume). `FAKE_UNAVAILABLE_TRACK` is a fixture song (ABBA, Collection `fx-sunny`) that Spotify "cannot play": the game swaps it for the next card. The fixture deck may hand it out first, and it is swapped for free, so a test that checks the music calls of a new song looks at the last two calls only. `fakeTrack` makes card data from the id for Collections with only Spotify links. `trackGate` holds the loading screen open in e2e.
- `CoverCredit` shows an attribution with a link back wherever a cover from Spotify is shown, because Spotify's terms ask for it.
