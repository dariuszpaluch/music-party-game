# Setup

How to install and run the app at home. What you need first: [README](../README.md#what-you-need). How to run an evening: [party.md](party.md). How to make song lists: [collections.md](collections.md).

## Run with Docker

```bash
cp .env.example .env     # then set the Spotify client id and secret (or see "Run without Spotify") and the two addresses
# put your CSV files in ./decks (the folder is in the repo)
docker compose up -d --build
```

This builds the image from the source and serves the app on port 3007. The data goes to the volume `music-party-game-data`. `./decks` is mounted at `/decks`. The app writes the results of a Year check and the years you confirm into the CSV files, so the folder must be writable.

A built image is also published as `ghcr.io/dariuszpaluch/music-party-game` (see [CI and releases](../CONTRIBUTING.md#ci-and-releases)). To use it, replace `build: .` with `image: ghcr.io/dariuszpaluch/music-party-game:<version>` in `docker-compose.yml`.

In `.env`, also set the two addresses ([below](#the-two-addresses)). Docker runs in production mode: without them, the QR code shows the address of the TV page (`127.0.0.1`), which phones cannot open, and the Spotify login is refused.

Open the TV page on the laptop at `http://127.0.0.1:3007/admin`. Phones open `http://<laptop-ip>:3007/`.

## Run without Spotify

You can play with only your own music files. Then you need no Spotify account, no Spotify app and no speaker: the music plays on the TV page.

1. Put the music files in a folder and set `MUSIC_DIR` to it. In Docker, turn on `MUSIC_DIR: /music` and the volume of the music in `docker-compose.yml`, and put your folder in that volume.
2. Make Collections where every Song has a path in the `file` column ([Song files](collections.md#song-files)). Each Song also needs a title, an artist and a year, in the CSV or in the tags of its file.
3. Leave `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` empty in `.env`. You still set `MUSIC_PARTY_PUBLIC_URL`. You do not need `MUSIC_PARTY_LOGIN_URL`.

Then start the app with Docker. From source, use `NODE_ENV=production pnpm start`: without `NODE_ENV=production` the app adds a fake Spotify that plays nothing you can hear.

- The app then sends nothing to Spotify. A Song whose file is missing is swapped for the next Card, also when it has a link.
- A Collection where one Song has only a link needs Spotify, so the game does not start with it. Switch the Song off in the Song list, or choose another Collection.
- A Song without a title, an artist or a year does not come up in the game. When too few Songs are left, the game does not start and the TV says "Za mało kart w talii".
- Without the keys and without `MUSIC_DIR` the app does not start in production. The error says what to set.

With the keys set, a game where every Song has a file starts without the login too. There is one exception: a Song with a link can need Spotify for a missing title, artist or year. Without the login the app leaves this Song out. When too few Songs are left, "Start gry" does not start the game and the TV asks you to connect Spotify. When the file of a Song with a link does not play, the TV then asks you to connect Spotify.

## The two addresses

Two addresses matter in production, and they can differ:

- `MUSIC_PARTY_PUBLIC_URL` is the address the phones open. It goes into the QR code. At home, set `MUSIC_PARTY_PUBLIC_URL=http://<laptop-ip>:3007`, for example `http://192.168.1.10:3007`.
- `MUSIC_PARTY_LOGIN_URL` is the address of the Spotify login. The redirect URI is `<this address>/api/spotify/callback`, and Spotify has rules for it ([the redirect URI rules](music-services/spotify.md#your-own-spotify-app)). Without an `https` domain, set `MUSIC_PARTY_LOGIN_URL=http://127.0.0.1:3007` and register `http://127.0.0.1:3007/api/spotify/callback` in your Spotify app.

With a domain behind a reverse proxy, set only `MUSIC_PARTY_PUBLIC_URL` to the `https` address: the login uses it too.

The phones keep their screen on during the party only when they open an `https` address. A browser does not allow it on `http`. There the game works the same, but a phone goes dark after its usual time. The TV page follows the same rule, but it also stays on at `http://127.0.0.1:3007`.

The TV must stay on one address, also after the login. So open it on `127.0.0.1`, not on `localhost` (`pnpm dev` redirects `localhost` there).

## Run from source

```bash
pnpm install
cp .env.example .env     # the app reads .env from the repo root
pnpm build
pnpm start               # http://127.0.0.1:3007, data in .data/
```

This is how you run a party without Docker. `pnpm dev` is only for development: it serves the Vite dev server (source files and a hot reload socket) to the whole network.

Outside production, without a Spotify client id, the app uses a fake speaker with made-up songs, so you can click through a game without Spotify. `pnpm dev` without `COLLECTIONS_DIR` uses the sample Collection in `decks/sample/`: 40 songs picked by the author, with made-up Spotify ids. Spotify cannot play them. `pnpm start` and Docker do not see this folder.

## Environment

The app reads its variables in one place, `src/config.ts`.

| Variable | Meaning |
| --- | --- |
| `MUSIC_PARTY_PUBLIC_URL` | Address the phones open, e.g. `http://192.168.1.10:3007`. It goes into the QR code. Default: the address the TV uses |
| `MUSIC_PARTY_LOGIN_URL` | Optional. Address of the Spotify login, e.g. `http://127.0.0.1:3007`. It builds the redirect URI. Default: `MUSIC_PARTY_PUBLIC_URL` |
| `HOST_KEY` | Optional. When set, `/admin` and the host API need it: the host types it once and the browser keeps it in a cookie. Empty: the TV is open to the network |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | Your Spotify app (see [the two addresses](#the-two-addresses)). Required in production, unless `MUSIC_DIR` is set ([Run without Spotify](#run-without-spotify)). Empty elsewhere: a fake speaker |
| `COLLECTIONS_DIR` | Folder with the collection files. Default `./decks`, and `decks/sample` in `pnpm dev`. The old name `DECKS_DIR` still works when `COLLECTIONS_DIR` is not set. Docker: `docker-compose.yml` mounts `./decks` at `/decks` (writable) and sets `COLLECTIONS_DIR=/decks`. A missing folder does not stop the app: the settings say so |
| `MUSIC_DIR` | Optional. Folder with your music files. The `file` column of a collection file holds a path in this folder ([Song files](collections.md#song-files)). The files play on the TV page, and their tags can give the title, the artist, the year and the cover. The app never writes to the folder. Who can get the files: [Security](#security). Empty: the `file` column is ignored. Docker: turn on `MUSIC_DIR: /music` and the read-only volume in `docker-compose.yml` |
| `MUSICBRAINZ_CONTACT` | Contact in the User-Agent of MusicBrainz requests (`MusicParty/1.0 ( <contact> )`). Empty: the project URL |
| `ANTHROPIC_API_KEY` | Optional. Claude API key. It works only with `HOST_KEY`: without it the app ignores the key and says so in the log. With both, the Year check asks MusicBrainz and Claude at the same time. Claude gets first the Songs that MusicBrainz did not confirm, and then others that are not settled yet. Each question costs money, so set a spend limit in the Claude Console. Empty: MusicBrainz only |
| `YEAR_CHECK_AI_MODEL` | Claude model of the Year check. Default `claude-opus-5-5` |
| `YEAR_CHECK_AI_LIMIT` | How many Songs one run of the Year check asks Claude about. Default `100`. After the limit the check goes on with MusicBrainz only, and the TV asks if Claude may get as many questions again. Claude can get a question about a Song that MusicBrainz confirms a moment later, so count on the full limit for a run with many Songs. With `0` Claude gets no question |
| `DATA_DIR` | `store.sqlite` (default `./.data`; `/data` in Docker) |
| `BACKUP_DIR` | Nightly backups of the data. Empty: no backups |
| `PORT` | HTTP port, default `3007` (`3000` in Docker) |
| `SENTRY_DSN` | Error tracking (GlitchTip or Sentry). It gets unexpected errors, and the reason, the error message and the id of a Song (its Spotify id, or a hash of the path of its Song file) when a Year check fails. Empty: off |

## Security

- Run the app only on your home network. Never put it on the internet.
- The TV (`/admin`) has no password by default. Set `HOST_KEY` to ask for a key once per browser. Without it, any guest on the network can control the game and see the hidden song through the host API. A Year check asks Claude only when `HOST_KEY` is set, because each question costs money.
- The Phone host needs no `HOST_KEY`. The host chooses this player in the settings on the TV. Of all the phones, only the phone of this player then gets the host controls, and the TV keeps them: [what it can do](features/host-controls.md#what-it-does). Without `HOST_KEY` a guest can make this choice too.
- Without `HOST_KEY`, a guest can also load the Song file that plays now, and its tags can hold the title. The address of the file is random and stops working when the song changes.
- The app opens only music files inside `MUSIC_DIR`. A collection file from a stranger cannot make it open another file: it refuses `..`, a path from the root of the disk and a link that points outside the folder.
- The Spotify tokens are stored as plain text in `store.sqlite` (`DATA_DIR`). Keep that folder private.
- The server answers only to an IP address, `localhost` or the host of `MUSIC_PARTY_PUBLIC_URL` or `MUSIC_PARTY_LOGIN_URL`. With a host name behind a proxy, set one of them, or requests get a 403.
- Please set `MUSICBRAINZ_CONTACT` (an e-mail or a project URL). MusicBrainz asks for a contact in the User-Agent.

To report a security problem, see [SECURITY.md](../SECURITY.md).

## Data and backups

The app keeps its data in `DATA_DIR/store.sqlite`: the game, the Spotify login, the chosen Collections, your song edits (title and artist), the Switched-off songs, and the last game of each played Song (its id and a game number). The app writes a CSV file only to save the result of a Year check or a year you confirmed.

A Year check sends the titles and the artists of the Songs to MusicBrainz. With `ANTHROPIC_API_KEY` and `HOST_KEY` it also sends the titles and the artists of Songs to Anthropic, also of some that MusicBrainz confirms, up to `YEAR_CHECK_AI_LIMIT` Songs in one run.

Your music files stay at home: the app sends no Song file, no path and no cover from a file to another service. When the Spotify keys are set and a Song has a link but no cover in its file, the app asks Spotify for the cover at the Reveal. When a Song with a link has no title, artist or year in the CSV or in the tags of its file, the app asks Spotify for them. Both requests send the Spotify id of the Song.

The store keeps no earlier versions of a value, and a replaced value is overwritten in the file. Nightly backups (`BACKUP_DIR`, when set) are copies of `store.sqlite`.

An update can reset the game that is saved. When the new version cannot read the saved game, the app starts with an empty lobby and default settings, and the players join again. The log says why. So do not update during a party. After an update, reload a TV page that was open. The rest of the data stays: the Spotify login, the chosen Collections, the speaker and the volumes, your song edits, the Switched-off songs and the Play history. A server restart does not reset the game, and neither does an update that can read it. The lost game is only in a nightly backup from before the update.

What the app deletes of the Spotify data, and when: [music-services/spotify.md](music-services/spotify.md#what-the-app-deletes). Details: [features/collections-and-songs.md](features/collections-and-songs.md).
