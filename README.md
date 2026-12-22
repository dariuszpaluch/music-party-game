# Music Party

A party music game for the home. A laptop on the TV shows the board. Guests join from their phones by scanning a QR code. Spotify plays the songs on a speaker. Each player puts the songs on a timeline, in the order of their release years.

The game state lives on the server, so a reload of any screen loses nothing. The TV and the phone screens are in Polish and English. Each device keeps its own choice.

The idea comes from the card game Hitster. This app is not affiliated with it or with its publisher.

## How the game works

- Each player starts with 1 card on a timeline and 2 tokens (never more than 5).
- On your turn a song plays, and you do not see its title or year. You select the Position on your timeline where its release year fits. A clock runs.
- Then the phone asks if you know the title and the artist. Type them for a token. A right typed answer pays at once, and the host judges any other answer.
- Other players may steal. A steal costs 1 token. The first to press "Kradnę!" is the thief and selects a Position on your timeline. If your Position was wrong and the thief's Position is right, the thief gets the card.
- The reveal shows the year. A right Position keeps the card on your timeline. With a wrong Position and no right steal, the card drops.
- Tokens also buy a skip (1) and a trade for a new card (3).
- The first player to reach the target number of cards wins. Leaders that tie play a tie-break.

The app has its own rules and does not copy a rulebook. The details are in [`docs/features/`](docs/features/README.md): [turn](docs/features/turn.md), [steal](docs/features/steal.md), [tokens](docs/features/tokens.md), [game end](docs/features/game-end.md).

## What you need

- Node 24 and pnpm, or Docker.
- A Spotify Premium account. Spotify does not allow remote playback without it.
- Your own Spotify app. Create it at <https://developer.spotify.com/dashboard> (Web API) and put its client id and secret in `.env`.
- The redirect URI of that app: `<login address>/api/spotify/callback`. The login address is `MUSIC_PARTY_LOGIN_URL`, or `MUSIC_PARTY_PUBLIC_URL` when that is not set. It must be `https`, or `http://127.0.0.1:<port>` (a loopback IP; `localhost` does not work). It must match exactly.
- A new Spotify app starts in development mode. It allows only a few users that you add by hand in the dashboard. Check the current limit there.
- Song lists (Collections): CSV files with Spotify links. See [Collection files](#collection-files).
- A Spotify speaker (for example Sonos) on the same network.

## Spotify rules and your risk

There is no public instance of this app, and there will not be one. You run it at home with your own Spotify client id. You are the one who accepts the Spotify terms, and you take the risk that Spotify objects to this use.

Read the [Developer Policy](https://developer.spotify.com/policy) and the [Developer Terms](https://developer.spotify.com/terms). These clauses touch the game:

- III.2: "Do not create a game, including trivia quizzes." ([Developer Policy, section III](https://developer.spotify.com/policy)). This app is a game. Spotify may switch off your client id at any time.
- IV.3.1.1: no long-term storage of Spotify content. The app deletes the Spotify data after each game (see [Data](#data)).
- II.4 and II.5: cover art and metadata need an attribution and a link back to Spotify. The reveal screen shows "Okładka: Spotify" next to a cover. It links to the song on Spotify. The app shows no Spotify logo.
- III.9: sending data to other services. The app sends song titles and artists to MusicBrainz to look up the original year. With `ANTHROPIC_API_KEY` it also sends them to Claude (Anthropic).

This is not legal advice.

## Run with Docker

```bash
cp .env.example .env     # then fill in the Spotify client id and secret
# put your CSV files in ./decks (the folder is in the repo)
docker compose up -d --build
```

This builds the image from the source and serves the app on port 3007. The data goes to the volume `music-party-game-data`. `./decks` is mounted at `/decks`. The app writes the results of a year check and the years you confirm into the CSV files, so the folder must be writable.

A built image is also published as `ghcr.io/dariuszpaluch/music-party-game` (see [CI and releases](#ci-and-releases)). To use it, replace `build: .` with `image: ghcr.io/dariuszpaluch/music-party-game:<version>` in `docker-compose.yml`.

Two addresses matter in production, and they can differ:

- `MUSIC_PARTY_PUBLIC_URL` is the address the phones open. It goes into the QR code, for example `http://192.168.1.10:3007`.
- `MUSIC_PARTY_LOGIN_URL` is the address of the Spotify login: the redirect URI is `<this address>/api/spotify/callback`. Spotify accepts an `http` redirect only on `127.0.0.1`. Without an `https` domain set `MUSIC_PARTY_LOGIN_URL=http://127.0.0.1:3007` and open the TV page on the laptop at `http://127.0.0.1:3007/admin`. Register `http://127.0.0.1:3007/api/spotify/callback` in your Spotify app.

With a domain behind a reverse proxy, set only `MUSIC_PARTY_PUBLIC_URL` to the `https` address: the login uses it too.

Open the TV page on the laptop at `http://127.0.0.1:3007/admin`. Phones open `http://<laptop-ip>:3007/`. How to run an evening: [`docs/party.md`](docs/party.md).

## Run from source

```bash
pnpm install
cp .env.example .env     # the app reads .env from the repo root
pnpm build
pnpm start               # http://127.0.0.1:3007, data in .data/
```

This is how you run a party without Docker. `pnpm dev` is only for development: it serves the Vite dev server (source files and a hot reload socket) to the whole network.

Without a Spotify client id the app uses a fake speaker with made-up songs, so you can click through a game without Spotify. `pnpm dev` without `COLLECTIONS_DIR` uses the sample Collection in `decks/sample/`: 40 songs picked by the author, with made-up Spotify ids. Spotify cannot play them. `pnpm start` and Docker do not see this folder.

Why `127.0.0.1` and not `localhost`: Spotify accepts an `http` redirect only for a loopback IP. The TV must stay on one address, also after the login, so open it on `127.0.0.1` (`pnpm dev` redirects `localhost` there).

## Security

- Run the app only on your home network. Never put it on the internet.
- The TV (`/admin`) has no password by default. Set `HOST_KEY` to ask for a key once per browser. Without it, any guest on the network can control the game and see the hidden song through the host API.
- The Spotify tokens are stored as plain text in `store.sqlite` (`DATA_DIR`). Keep that folder private.
- The server answers only to an IP address, `localhost` or the host of `MUSIC_PARTY_PUBLIC_URL` or `MUSIC_PARTY_LOGIN_URL`. With a host name behind a proxy, set one of them, or requests get a 403.
- Please set `MUSICBRAINZ_CONTACT` (an e-mail or a project URL). MusicBrainz asks for a contact in the User-Agent. Without it the app sends the project URL.

To report a security problem, see [CONTRIBUTING.md](CONTRIBUTING.md#security).

## Environment

The app reads its variables in one place, `src/config.ts`.

| Variable | Meaning |
| --- | --- |
| `MUSIC_PARTY_PUBLIC_URL` | Address the phones open, e.g. `http://192.168.1.10:3007`. It goes into the QR code. Default: the address the TV uses |
| `MUSIC_PARTY_LOGIN_URL` | Optional. Address of the Spotify login, e.g. `http://127.0.0.1:3007`. It builds the redirect URI. Default: `MUSIC_PARTY_PUBLIC_URL` |
| `HOST_KEY` | Optional. When set, `/admin` and the host API need it: the host types it once and the browser keeps it in a cookie. Empty: the TV is open to the network |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | Your Spotify app. Register the redirect URI `<login address>/api/spotify/callback` there (see Run with Docker). Required in production. Empty elsewhere: a fake speaker |
| `COLLECTIONS_DIR` | Folder with the collection files. Default `./decks`, and `decks/sample` in `pnpm dev`. The old name `DECKS_DIR` still works when `COLLECTIONS_DIR` is not set. Docker: `docker-compose.yml` mounts `./decks` at `/decks` (writable) and sets `COLLECTIONS_DIR=/decks`. A missing folder does not stop the app: the settings say so |
| `MUSICBRAINZ_CONTACT` | Contact in the User-Agent of MusicBrainz requests (`MusicParty/1.0 ( <contact> )`). Empty: the project URL |
| `ANTHROPIC_API_KEY` | Optional. Claude API key. With it, the year check asks Claude about each song that MusicBrainz did not confirm. Each question costs money. Empty: MusicBrainz only |
| `YEAR_CHECK_AI_MODEL` | Claude model of the year check. Default `claude-opus-5-5` |
| `YEAR_CHECK_AI_LIMIT` | How many songs one run of the year check asks Claude about. Default `100`. With `0` the check stops at the first song that needs Claude |
| `DATA_DIR` | `store.sqlite` (default `./.data`; `/data` in Docker) |
| `BACKUP_DIR` | Nightly backups of the data. Empty: no backups |
| `PORT` | HTTP port, default `3007` (`3000` in Docker) |
| `SENTRY_DSN` | Error tracking (GlitchTip or Sentry). Empty: off |

## Collection files

The app reads every `*.csv` file of `COLLECTIONS_DIR` as one Collection. A new Collection needs only new files in the folder, no code change. The repo has only a sample Collection for `pnpm dev` (`decks/sample/`). You make your own, or you convert a list you already have.

- The CSV has a header row (column names ignore case). Only the `spotify` column (a Spotify link of the song) is required. `artist`, `title`, `year`, `status`, `proposed_musicbrainz` and `proposed_ai` are optional, other columns are ignored. A row without a Spotify link is skipped, and so is a year that is not four digits.
- `status` says who settled the year. `confirmed`: you confirmed or changed it in the song list. `auto-confirmed`: a year check confirmed it. `to-confirm`: you must decide. Empty: not checked.
- `proposed_musicbrainz` is the other year that MusicBrainz gave. `proposed_ai` is the answer of Claude: a year or `unknown`. When both give the same other year, the check changes `year` and leaves `proposed_musicbrainz` empty.
- The check asks Claude only with `ANTHROPIC_API_KEY`. `YEAR_CHECK_AI_MODEL` and `YEAR_CHECK_AI_LIMIT` set the model and the number of songs (see [Environment](#environment)).
- The app writes only these four columns: `year`, `status`, `proposed_musicbrainz` and `proposed_ai`. It adds a missing one at the end, and keeps the rest of the file as it is.
- A row without title, artist or year gets them from Spotify when a game starts. A row with all three makes no Spotify call for data: Spotify only plays it.
- The Collection code is the file name without `.csv` (`rock-classics.csv` -> `rock-classics`). The saved choice of Collections uses it, so do not rename a file.
- Each year the app changes in a CSV file adds a line to `year-changes.log` in the same folder, with the old and the new year. The app never reads this file.
- A song has one year, also when it is in several files. The year with the strongest status wins: `confirmed`, then `auto-confirmed`, then `to-confirm`, then no status. Between equal statuses the earliest year wins.

The `.json` file with the same name as the CSV is optional. It describes how the Collection looks in the lobby:

```json
{
  "name": "Rock 🇵🇱 🇬🇧",
  "color": "#FB81B5",
  "icon": "zap",
  "order": 5
}
```

| Field | Meaning | Without it |
| --- | --- | --- |
| `name` | Name on the tile, in the song list and on the TV | the file name without `.csv` |
| `color` | Colour of the tile, `#RRGGBB` | grey `#B8B8C8` |
| `icon` | An icon of the app: a name from `lucide.json` or `vinyl`, `disco-ball` | `disc`; an unknown name shows `vinyl` |
| `order` | Place in the list, smallest first. The first Collection is picked until the host chooses | after the Collections with `order`, by file name |

A missing or broken `.json` does not hide the Collection: the server logs it and uses the defaults.

### Where to get song lists

Two public sources list songs of the card game this app is inspired by. Download them by hand and turn them into your own CSV files. The app downloads nothing.

- <https://hitster.jumboplay.com/hitster-assets/gameset_database.json>: card number -> Spotify id.
- <https://github.com/andygruber/songseeker-hitster-playlists> (MIT): CSV files with `Card#,Artist,Title,Year`.

I play with my own Collections. They are not in the repo. If you want them, write to me at <dariusz.paluch.it@gmail.com>.

## Data

The app keeps its data in `DATA_DIR/store.sqlite`: the game, the Spotify login, the chosen Collections, your song edits (title and artist), and the switched-off songs. The results of a year check and the years you confirm go into the CSV files.

A year check sends the titles and the artists of the songs to MusicBrainz. With `ANTHROPIC_API_KEY` it also sends the title and the artist of each song that MusicBrainz did not confirm to Anthropic.

The app does not keep the data it gets from Spotify (title, artist, year, cover). It deletes it when the host presses "Zakończ grę" (End game), starts a new game, or at a server restart after a game ended. The end screen of a running server still shows the last song, so the data stays until the host leaves it. The app keeps the Spotify ids, your edits and the switched-off songs. It writes a CSV file only to save the result of a year check or a year you confirmed. The store keeps no earlier versions of a value, and a replaced value is overwritten in the file. Nightly backups (`BACKUP_DIR`, when set) are copies of `store.sqlite`: they can hold the Spotify data of a running game for their retention time. Details: [`docs/features/collections-and-songs.md`](docs/features/collections-and-songs.md).

## Development

```bash
pnpm test        # Jest, with the game simulator (random games, fixed seed)
pnpm test:e2e    # Playwright: desktop, android, ios (e2e/, own game per test)
pnpm check       # name check, format, lint, typecheck (app and tests) and Jest
```

`pnpm dev` also writes every request line, and the clicks of every open page, to `dev-logs/dev.log` (git ignores it). The terminal shows the same request lines in dev and in production.

`tsc` is TypeScript 7 (the native compiler), installed as `@typescript/native`. The `typescript` package is TypeScript 6, because ts-jest and ts-node need the JS compiler API, and TypeScript 7 has no stable one.

How the code is built:

| Folder | What |
| --- | --- |
| `src/server/` | Express: game rules (`game/`), Collections (`collections/`), songs, years, music, realtime, host and player routes |
| `src/frontend/tv/`, `phone/` | The TV and the phone screens. `ui/` is the design system, `shared/` holds texts (`i18n.ts`) and helpers |
| `src/shared/` | Types and limits that both sides read |
| `src/simulation/` | The game simulator (random games in Jest) |

## Documentation

- [`docs/architecture.md`](docs/architecture.md): the map of the code, the rules it must keep and the shared parts.
- [`docs/features/`](docs/features/README.md): what each feature does, how it is built and where it differs from the design.
- [`docs/party.md`](docs/party.md): how to run a party as the host.

## CI and releases

Pull requests run lint, format, typecheck, Jest, build and e2e (desktop, android, ios), and their commits must be [conventional commits](https://www.conventionalcommits.org). Every push to `master` runs `.github/workflows/release.yml`. It runs the same checks first (the CI workflow, with the e2e tests). Then, when `feat:`, `fix:` or `chore(deps):` commits are new, it pushes `ghcr.io/dariuszpaluch/music-party-game:<version>` (amd64, arm64) and creates the tag and the GitHub Release. The release tools are in `devDependencies` (lockfile), and every action is pinned by commit SHA. Renovate keeps both up to date.

## Contributing

Bugs, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE), Copyright (c) 2026 Dariusz Paluch. Third-party code, fonts and images: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
