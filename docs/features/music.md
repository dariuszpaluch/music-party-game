# Music (Spotify and the speaker)

## What it does

- The app plays the songs through Spotify Connect on a speaker (for example Sonos). It needs a Spotify Premium account.
- The host logs in once ("Połącz" in the lobby alert), picks the speaker in the lobby and tests it. A speaker shows up in Spotify Connect only when a Spotify app is active on it.
- Two volumes (kv key `music`): `volume` (the most the speaker plays: the reveal, the test, "Ciszej" / "Głośniej") and `guessVolume` (while players guess, default 25, so people can talk). The steal window uses the guess volume. The reveal sets `volume`, with no new play call.
- A song of a turn starts at the "Piosenka gra od" second (default 30), at the guess volume. Volume is set first, then the play (Spotify does not keep the order of calls sent together).
- Covers come from Spotify oEmbed, asked by the server only after the reveal. The 300 px URL is swapped for the 640 px one so the TV is sharp. Only `https://i.scdn.co` and `https://*.spotifycdn.com` are allowed (also in the CSP `img-src`). Without an answer the reveal shows a placeholder.
- A track Spotify cannot play (`track-unavailable`) is swapped for the next card (see `turn.md`). The adapter maps a 404/403 of the play to it when `GET /v1/tracks/{id}?market=from_token` says 404 or `is_playable: false`. A failed check counts as playable.
- Other problems (offline speaker, expired login, no Premium, rate limit) keep the card. The host sees the text and "Spróbuj ponownie". A music failure never stops the game and is never an error answer: it is saved in the turn (`problem`).
- Without `SPOTIFY_CLIENT_ID` the app uses a fake speaker with made-up devices, so dev and tests need no Spotify.

## Design

The speaker picker and the test icon are on the host screen, and the picker stays in the lobby side panel (it is needed before Start).

## Code

- `src/server/music/musicPlayer.ts` - `MusicBackend`. The real adapter (Authorization Code flow, `fetch`, no SDK) and the fake are in the same folder.
- `src/server/game/turnEffects.ts` - the music around a turn.

## Decisions and limits

- Login: `state` is single use and lasts 10 min. The redirect address must match the one in the Spotify app. In dev it is always `http://127.0.0.1:<port>/api/spotify/callback` (Spotify accepts `http` only for a loopback IP). In production the address is `MUSIC_PARTY_LOGIN_URL`, or `MUSIC_PARTY_PUBLIC_URL` when it is not set (the QR code always uses the public URL). Behind a proxy `req.protocol` is `http`, so the address is not guessed from it.
- Music effects run one after another. A fast "Następny" must not play the new song before the old reveal has set its volume. Every music result names its track, so a result that arrives after the turn moved on is dropped.
- The pause is silent: no effect calls `play` or `setVolume` while the game is paused. The retry route refuses `paused`.
- The size swap of covers is not a documented Spotify API. If it stops working, drop it and keep 300 px.
- After a music effect asks for the speaker, it reads the game again and stops when the game is paused or the turn moved on (the host may have paused, or pressed "Następny", while the speaker was asked).
- The retry route plays the reveal again, not the song, when the turn is already revealed. A restart between the saved reveal and its music would leave the volume at half and no cover.