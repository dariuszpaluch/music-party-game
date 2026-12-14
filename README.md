# Music Party (`@home/music-party`)

A party music game for the home, with year cards on a timeline. A laptop on the TV shows the board (the host screen). Guests join from their phones by scanning a QR code and typing a name. The game state lives on the server, so a reload of any screen loses nothing.

How to start a party (host link, Spotify, speaker): [`docs/party.md`](docs/party.md). Build log: [`docs/tasks.md`](docs/tasks.md). Design: the [design canvas](https://example.com/private-design) (Claude artifact, all host and phone screens) and its files in [`docs/mockups/`](docs/mockups) (open them as text, they need the canvas viewer to render).

## Run locally

```bash
cp apps/music-party/.env.example apps/music-party/.env   # once; dev reads .env from the app folder
pnpm dev:music-party                        # http://127.0.0.1:3007, data in apps/music-party/.data
pnpm --filter @home/music-party build       # tsc (server), Vite build of the browser code, copies icons and views
pnpm test apps/music-party                  # Jest, with the game simulator (random games, fixed seed)
pnpm --filter @home/music-party test:e2e    # Playwright: desktop, ios, android (e2e/, own game per test)
```

- Phone: `http://<laptop-ip>:3007/` - the join page.
- Host screen: `http://127.0.0.1:3007/admin`. It has no password: the game runs only at home, so anyone on the network can open it.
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
| `MUSIC_PARTY_PUBLIC_URL` | Address the phones open, e.g. `https://music-party.example.com`. It goes into the QR code. Default: the address the host screen uses |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | The Spotify app (developer.spotify.com/dashboard, Web API). Register the redirect URI `${MUSIC_PARTY_PUBLIC_URL}/api/spotify/callback` there (https or `http://127.0.0.1:<port>`, exact match). Required in production. Empty elsewhere: a fake speaker with made-up devices, so dev and tests need no Spotify |
| `DECKS_DIR` | Folder with the song lists: every `*.csv` file is one edition, described by the `.json` file of the same name (see [Deck files](#deck-files)). Default `/path/to/decks`. Docker: `docker-compose.yml` mounts the NAS folder read-only at `/decks` and sets `DECKS_DIR=/decks`. A missing folder does not stop the app: the settings say so |
| `MUSICBRAINZ_CONTACT` | Contact in the User-Agent of MusicBrainz requests (`MusicParty/1.0 ( <contact> )`), e.g. an e-mail or a project URL. MusicBrainz asks for one. Empty: `MusicParty/1.0 ( https://github.com/dariuszpaluch/music-party-game )` |
| `DATA_DIR` | `store.sqlite` (default `./.data`; `/data` in Docker) |
| `BACKUP_DIR` | Nightly kv backups (core) |
| `PORT` | HTTP port, default `3007` (`3000` in Docker) |
| `SENTRY_DSN` | GlitchTip DSN. Empty: off |

## How it works

- `src/server/game/` - the game rules as pure functions (`lobby.ts`, `turn.ts`), the saved state (`state.ts`, one kv document `game`) and what each screen may see (`views.ts`). The current song is in no view before the reveal. `turnEffects.ts` does the music around a turn: the host's guess volume and play from the start while guessing, the maximum volume and the cover at the reveal, and a track Spotify cannot play is swapped for the next card. A music failure shows on the host screen with a retry button; it never stops the game. `gameRoutes.ts`: `POST /api/host/game/start`, `/next`, `/retry`, `/replay`, `/restart`, `POST /api/player/select` (a tap on a gap: only a selection, the TV shows it as a preview; the gap-pick timeout takes it as confirmed), `POST /api/player/pick` ("Zatwierdź" on my turn: the title step starts and the TV shows the gap) and `POST /api/player/lock-in`.
- Covers: Spotify oEmbed (`src/server/music/cover.ts`), asked by the server only after the reveal, no token needed. Without an answer the reveal shows a placeholder.
- `src/server/realtime/hub.ts` - one Server-Sent Events stream per open screen. After each change every stream gets a fresh view of its own (event `view`).
- `src/server/host/` - the host API (no access check). `src/server/player/` - join and the phone's stream.
- `src/frontend/` - React. `app/app.ts` picks the screen by the address: `/admin` is the host screen, `/` the phone. All texts are in `shared/i18n.ts` (Polish and English).
- `src/frontend/ui/` - the design system: `tokens.css` (the only place for colours, radii and fonts) and the shared components that every screen builds from (list and props: [`ui/README.md`](src/frontend/ui/README.md)). Icons are Lucide, generated into `shared/lucide.ts` from `lucide.json` with `pnpm icons:lucide`; only the 4 game icons and the logo are own SVG. The app icons (PWA and favicon) are drawn into `src/public/icons/` (with `icon-source.svg`) by `node apps/music-party/scripts/generate-icons.cjs`. Fonts (Bricolage Grotesque, Inter, Archivo, Monoton for the neon signs) load from Google Fonts in `src/views/index.ejs`.
- `src/server/years/` - original years. Many editions have the Spotify year of a remaster or compilation. The host starts a check in the settings or in the song list (all songs, or one row); the tracks wait in a queue and the app searches MusicBrainz for each track without a printed year (editions where not every row has `year_source` `card`), one request at a time, at most 1 per second, and saves after each track in the kv key `years`. A year is `ok`, `unsure` (the host sees it on the "Niepewne" tab of the song list and fixes it in the edit dialog) or `fixed` (by hand; never asked again). The deck uses: fixed year, printed year, ok MusicBrainz year, CSV year. The rule is in `assess.ts`; title and artist cleaning is in `src/server/text/normalize.ts`.
- `src/server/music/` - the speaker. `MusicBackend` = `MusicPlayer` (devices, play from the start, volume, pause, resume) + the Spotify login. `spotifyMusic.ts` is the real one (Web API over fetch; tokens in the kv key `spotify-auth`, refreshed before they expire and on a 401). `fakeMusic.ts` is used without `SPOTIFY_CLIENT_ID` and in all tests. The host's picked speaker and volume are in the kv key `music`. Phones get nothing about Spotify.

## Deck files

The app reads every `*.csv` file of `DECKS_DIR` as one edition. A new deck needs only new files in the folder, no code change.

- The CSV has the columns `card,artist,title,year,year_source,spotify`.
- The edition code is the file name up to the first `-` (`aaae0010-original-rock.csv` -> `aaae0010`). The saved pick and a running game use it, so do not rename the start of a file. When two files have the same code, the first by name is used.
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
