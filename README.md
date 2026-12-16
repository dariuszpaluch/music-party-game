# Music Party

A party music game for the home, with year cards on a timeline. A laptop on the TV shows the board (the host screen). Guests join from their phones by scanning a QR code and typing a name. The game state lives on the server, so a reload of any screen loses nothing.

How to start a party (host link, Spotify, speaker): [`docs/party.md`](docs/party.md). What each feature does, how it is built and where it differs from the design: [`docs/features/`](docs/features/README.md).

## Run locally

Needs Node 24 (`.nvmrc`) and pnpm (`corepack enable` installs the version from `packageManager`).

```bash
pnpm install
cp .env.example .env     # once; dev reads .env from the repo root
pnpm dev                 # http://127.0.0.1:3007, data in .data/
pnpm build               # tsc (server), Vite build of the browser code, copies icons and views
pnpm start               # runs build/
pnpm test                # Jest, with the game simulator (random games, fixed seed)
pnpm test:e2e            # Playwright: desktop, ios, android (e2e/, own game per test)
pnpm check               # format check, lint, typecheck (app and tests) and Jest
```

`tsc` is TypeScript 7 (the native compiler), installed as `@typescript/native`. The `typescript` package is TypeScript 6, because ts-jest and ts-node need the JS compiler API, and TypeScript 7 has no stable one.

Docker: `docker compose up -d --build` builds the image and runs it on port 3007, with the data in the volume `music-party-game-data` and the song lists from `./decks`. `scripts/smoke-test.sh <image>` starts a built image without network and checks `/healthz`, the page and the error tracking files.

- Phone: `http://<laptop-ip>:3007/` - the join page.
- Host screen: `http://127.0.0.1:3007/admin`. It has no password by default: the game runs only at home, so anyone on the network can open it. Set `HOST_KEY` to ask for a key once per browser.
- Why `127.0.0.1` and not `localhost`: Spotify accepts an `http` return address after the login only as a loopback IP (`http://127.0.0.1:<port>`), not as `localhost`. Every other address must be `https`. So in dev the return address is always `http://127.0.0.1:3007/api/spotify/callback` (register it in the Spotify app), and `localhost` redirects to `127.0.0.1`. The host screen then stays on one address, also after the login.

## Logs

Every request writes one line to the terminal, in dev and in production, after an ISO time:

- An action (POST, PUT, DELETE): who made it (the player's name, `host`, or `guest` for a join), the action, the body and the answer, e.g. `Ola POST player/pick {"gap":2} -> 204 3ms` or `... -> 400 time-over 2ms`. Seat tokens and the Spotify login code never go into the log.
- A read: `GET /api/host/music 200 1ms`. What a game change did: `round 2: Ola guesses ...`, `reveal: right`.

`pnpm dev` also writes the same lines to `dev-logs/dev.log` (git ignores it) and adds the clicks of every open page: `click phone/phone-game: "Zatwierdź miejsce" (button)` - the screen, the name of what was clicked (its `aria-label`, its text or its `data-testid`) and its role. Each start of the server (nodemon restarts it on a code change) adds a `START <time>` line; the file keeps growing, so it holds the whole flow. A build has no click log and writes no file.

## Environment

The app reads its variables in one place, `src/config.ts`, with the defaults below. The rest of the code reads `config` from there.

| Variable | Meaning |
| --- | --- |
| `MUSIC_PARTY_PUBLIC_URL` | Address the phones open, e.g. `https://music-party.example.com`. It goes into the QR code. Default: the address the host screen uses. The server answers only to an IP address, `localhost` or the host of this URL: with a host name behind a proxy, set it, or the request is refused (403) |
| `HOST_KEY` | Optional. When set, `/admin` and the host API need it: the host types it once and the browser keeps it in a cookie. Empty: the host screen is open to the network |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | The Spotify app (developer.spotify.com/dashboard, Web API). Register the redirect URI `${MUSIC_PARTY_PUBLIC_URL}/api/spotify/callback` there (https or `http://127.0.0.1:<port>`, exact match). Required in production. Empty elsewhere: a fake speaker with made-up devices, so dev and tests need no Spotify |
| `DECKS_DIR` | Folder with the song lists: every `*.csv` file is one edition, described by the `.json` file of the same name (see [Deck files](#deck-files)). Default `./decks`. Docker: `docker-compose.yml` mounts `./decks` read-only at `/decks` and sets `DECKS_DIR=/decks`. A missing folder does not stop the app: the settings say so |
| `MUSICBRAINZ_CONTACT` | Contact in the User-Agent of MusicBrainz requests (`MusicParty/1.0 ( <contact> )`), e.g. an e-mail or a project URL. MusicBrainz asks for one. Empty: `MusicParty/1.0` |
| `DATA_DIR` | `store.sqlite` (default `./.data`; `/data` in Docker) |
| `BACKUP_DIR` | Nightly kv backups (`src/server/core/kv/maintenance.ts`). Empty: no backups |
| `PORT` | HTTP port, default `3007` (`3000` in Docker) |
| `SENTRY_DSN` | GlitchTip DSN. Empty: off |

## How it works

The game state lives on the server (one kv document `game`). The rules are pure functions in `src/server/game/`. The TV (`/admin`, host screen) and the phones (`/`) are React apps that get their own live view over Server-Sent Events. The song never reaches a screen before the reveal. Music plays through Spotify Connect on a speaker.

| Folder | What |
| --- | --- |
| `src/server/` | Express: game rules (`game/`), decks, songs, years, music, realtime, host and player routes |
| `src/frontend/host/`, `phone/` | The TV and the phone screens. `ui/` is the design system, `shared/` holds texts (`i18n.ts`, Polish and English) and helpers |
| `src/shared/` | Types and limits that both sides read |
| `src/simulation/` | The game simulator (random games in Jest) |

The map of the code, the rules it must keep and the shared parts: [`docs/architecture.md`](docs/architecture.md).

Features: [lobby and join](docs/features/lobby-and-join.md), [decks and songs](docs/features/decks-and-songs.md), [years](docs/features/years.md), [turn](docs/features/turn.md), [tokens](docs/features/tokens.md), [steal](docs/features/steal.md), [game end](docs/features/game-end.md), [undo](docs/features/undo.md), [host controls](docs/features/host-controls.md), [music](docs/features/music.md), [no-phone mode](docs/features/no-phone-mode.md), [intro and rules](docs/features/intro-and-rules.md), [ui](docs/features/ui.md), [realtime and state](docs/features/realtime-and-state.md), [simulation](docs/features/simulation.md).

## Deck files

The app reads every `*.csv` file of `DECKS_DIR` as one edition. A new deck needs only new files in the folder, no code change.

- The CSV has a header row. Only the `spotify` column (a track link) is required. `artist`, `title`, `year` and `year_source` are optional, other columns are ignored. A row without a Spotify link is skipped, and so is a year that is not four digits.
- A row without title, artist or year gets them from Spotify when a game starts, and its year gets one MusicBrainz look-up. A row with all three makes no Spotify call for data: Spotify only plays it.
- The app does not keep the data it gets from Spotify. It deletes it when the host presses "Zagraj jeszcze raz" or "Zakończ grę", starts a new game, or restarts the server after a game ended. The end screen of a running server still shows the last song, so the data stays until the host leaves it. It keeps the track ids, the MusicBrainz years, the host's year fixes and edits, and the switched-off songs. It never writes the CSV files.
- The edition code is the file name without `.csv` (`rock-classics.csv` -> `rock-classics`). The saved pick uses it, so do not rename a file.
- The year of an edition counts as printed on the card when every row has `year_source` `card`. Those years are never checked in MusicBrainz.

The `.json` file with the same name as the CSV describes how the deck looks in the lobby:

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
| `order` | Place in the list, smallest first. The first edition is picked until the host chooses | after the decks with `order`, by file name |

A missing or broken `.json` does not hide the deck: the server logs it and uses the defaults.

## CI and releases

Pull requests run lint, format, typecheck, Jest, build and e2e (desktop, android, ios), and their commits must be [conventional commits](https://www.conventionalcommits.org). Every push to `master` runs `.github/workflows/release.yml`: when `feat:`, `fix:` or `chore(deps):` commits are new, it pushes `ghcr.io/dariuszpaluch/music-party-game:<version>` (amd64, arm64) and creates the tag and the GitHub Release.
