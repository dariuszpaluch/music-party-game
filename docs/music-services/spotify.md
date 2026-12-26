# Spotify

What Spotify needs before a party, the Spotify rules and your risk, and what the app deletes of the Spotify data. Where to put the values: [setup.md](../setup.md).

## What you need

- A Spotify Premium account. Spotify does not allow remote playback without it.
- Your own Spotify app (see below).
- A Spotify Connect speaker (for example Sonos) on the same network.

## Your own Spotify app

- Create it at <https://developer.spotify.com/dashboard> (Web API). Put its client id and secret in `.env` (`SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`).
- Register the redirect URI of that app: `<login address>/api/spotify/callback`. The login address is `MUSIC_PARTY_LOGIN_URL`, or `MUSIC_PARTY_PUBLIC_URL` when that is not set ([the two addresses](../setup.md#the-two-addresses)).
- The redirect URI must be `https`, or `http://127.0.0.1:<port>`. Spotify accepts an `http` redirect only for a loopback IP: `localhost` does not work. The URI must match exactly.
- A new Spotify app starts in development mode. It allows only a few users that you add by hand in the dashboard. Check the current limit there.

## Spotify rules and your risk

There is no public instance of this app, and there will not be one. You run it at home with your own Spotify client id. You are the one who accepts the Spotify terms, and you take the risk that Spotify objects to this use.

Read the [Developer Policy](https://developer.spotify.com/policy) and the [Developer Terms](https://developer.spotify.com/terms). These clauses touch the game:

- III.2: "Do not create a game, including trivia quizzes." ([Developer Policy, section III](https://developer.spotify.com/policy)). This app is a game. Spotify may switch off your client id at any time.
- IV.3.1.1: no long-term storage of Spotify content. The app deletes the Spotify data after each game (see [What the app deletes](#what-the-app-deletes)).
- II.4 and II.5: cover art and metadata need an attribution and a link back to Spotify. The Reveal shows "Okładka: Spotify" next to a cover from Spotify. It links to the Song on Spotify. The app shows no Spotify logo.
- III.9: sending data to other services. The app sends song titles and artists to MusicBrainz to look up the Original year. With `ANTHROPIC_API_KEY` and `HOST_KEY` it also sends them to Claude (Anthropic).

This is not legal advice.

## What the app deletes

The app does not keep the data it gets from Spotify (title, artist, year, cover). It deletes it when the host presses "Zakończ grę" (End game), starts a new game, or when the server starts after a game ended. The end screen of a running server still shows the last Song, so the data stays until the host leaves it.

The app keeps the Spotify ids. The other data it keeps: [Data and backups](../setup.md#data-and-backups). Nightly backups (`BACKUP_DIR`, when set) can hold the Spotify data of a running game for their retention time.
