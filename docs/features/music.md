# Music (Spotify and the speaker)

## What it does

- The app plays the songs through Spotify Connect on a speaker (for example Sonos). It needs a Spotify Premium account.
- The host logs in once ("Połącz" in the lobby alert). The host picks the speaker in the lobby and tests it with the speaker icon. The device list refreshes when the page gets focus. A speaker shows up in Spotify Connect only when a Spotify app is active on it.
- Two volumes (kv key `music`): `volume` (the most the speaker plays: the reveal, the test, "Ciszej" / "Głośniej") and `guessVolume` (while players guess, default 25, so people can talk). The steal window uses the guess volume. The reveal sets `volume`.
- A song of a turn starts at the "Piosenka gra od" second (default 30), at the guess volume. Volume is set first, then the play (Spotify does not keep the order of calls sent together).
- At the reveal the volume goes up. No new play call.
- Covers come from Spotify oEmbed, asked by the server only after the reveal (no token needed). The 300 px URL is swapped for the 640 px one so the TV is sharp. Only `https://i.scdn.co` and `https://*.spotifycdn.com` are allowed (also in the CSP `img-src`). Without an answer the reveal shows a placeholder.
- A track Spotify cannot play (`track-unavailable`) is swapped for the next card (see `turn.md`). The adapter maps a 404/403 of the play to it when `GET /v1/tracks/{id}?market=from_token` says 404 or `is_playable: false`. A failed check counts as playable.
- Other problems (offline speaker, expired login, no Premium, rate limit) keep the card. The host sees the text and "Spróbuj ponownie". A music failure never stops the game and is never an error answer: it is saved in the turn (`problem`).
- Phones get nothing about Spotify.
- Without `SPOTIFY_CLIENT_ID` the app uses a fake speaker with made-up devices, so dev and tests need no Spotify. In dev the lobby says "Spotify (fake)".

## Design

Boards: `Host-Lobby`, `Host-Lobby-NoSpotify`, `UI-SongControls`, `DS-SongControls`.

The speaker picker and the test icon follow the canvas, with one difference: the picker stays in the lobby side panel (it is needed before Start).

## Code

- `src/server/music/musicPlayer.ts` - `MusicBackend` = `MusicPlayer` (devices, play from a position, volume, pause, resume, seek) + the login.
- `src/server/music/spotifyMusic.ts` - the real adapter: Authorization Code flow, Web API over `fetch`, no SDK. Tokens in the kv key `spotify-auth`, refreshed 60 s before expiry and once on a 401. A refused refresh means "log in again".
- `src/server/music/fakeMusic.ts` - the fake: five devices, three with problems (asleep, locked, no volume). It records the calls. The fixture track `CCCCCCCCCCCCCCCCCCCCC1` is unplayable.
- `src/server/music/musicRoutes.ts` - host routes: `GET /api/host/spotify/login`, `GET /api/spotify/callback`, `GET /api/host/music`, `POST /api/host/music/speaker`, `/volume`, `/guess-volume`, `/test`. Problems answer 409 `{ error: code }`.
- `src/server/music/cover.ts` - the cover lookup (cached in memory).
- `src/server/game/turnEffects.ts` - the music around a turn: `playTurn`, `replayTurn`, `revealTurn`, `pauseTurn`, `resumeTurn`, `seekTurn`.
- `src/shared/music.ts` - problem codes and status types. `src/config.ts` - env variables (see the app `README.md`).

## Decisions and limits

- Login: `state` is single use and lasts 10 min. The redirect address must match the one in the Spotify app. In dev it is always `http://127.0.0.1:<port>/api/spotify/callback` (Spotify accepts `http` only for a loopback IP). In production the address is `MUSIC_PARTY_PUBLIC_URL`. Behind a proxy `req.protocol` is `http`, so the address is not guessed from it.
- `error=access_denied` (the host said no) comes without a code: the host goes back to the screen, still not connected.
- Music effects run one after another. A fast "Następny" must not play the new song before the old reveal has set its volume. Every music result names its track, so a result that arrives after the turn moved on is dropped.
- The pause is silent: no effect calls `play` or `setVolume` while the game is paused. The retry route refuses `paused`.
- The slider value is saved before the speaker is asked, so the slider keeps its place when the speaker refuses.
- The song length comes from `GET /v1/tracks/{id}` after a play. A failed request gives null. The fake has no length.
- During a game the speaker is changed in the in-game settings window (the lobby panel is gone then).
- The Home Assistant volume fallback is not built.
- The size swap in `cover.ts` is not a documented Spotify API. If it stops working, drop it and keep 300 px.

## Tests

- Jest: `server/music/spotifyMusic.test.ts`, `musicRoutes.test.ts`, `cover.test.ts`, `server/game/turnEffects.test.ts`, `gameRoutes.test.ts`.
- e2e: `speaker.spec.ts`.
