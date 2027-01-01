# Music Party

A music game for a party at home: players hear a Song and put its Card on their Timeline by its release year.

The idea comes from the card game Hitster. This app is not affiliated with it or with its publisher.

<p>
  <img alt="Node.js 24" src="https://img.shields.io/badge/Node.js-24-5FA04E?logo=nodedotjs&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white">
  <img alt="Express 5" src="https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white">
  <img alt="pnpm" src="https://img.shields.io/badge/pnpm-F69220?logo=pnpm&logoColor=white">
  <img alt="Docker" src="https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white">
  <img alt="Spotify Connect" src="https://img.shields.io/badge/Spotify-Connect-1DB954?logo=spotify&logoColor=white">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-blue"></a>
</p>

<!-- `pnpm docs:screenshots` makes the images, with the frame of the TV or the phone. -->

### On the TV

<table>
  <tr>
    <td align="center">
      <img src="docs/images/tv-lobby.png" width="420" alt="The TV lobby: the QR code to join, 6 players and the Collections"><br>
      <sub><b>Lobby</b>: guests scan the QR code to join</sub>
    </td>
    <td align="center">
      <img src="docs/images/tv-turn.png" width="420" alt="The TV during a Turn: 8 Cards on the Timeline and the Card with a question mark"><br>
      <sub><b>Turn</b>: 8 Cards on the Timeline, the 9th is a mystery</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/images/tv-right-position.png" width="420" alt="The TV at the Reveal of a right Position: the year, the title and the artist of the Song"><br>
      <sub><b>Right Position</b>: the player keeps the Card</sub>
    </td>
    <td align="center">
      <img src="docs/images/tv-steal.png" width="420" alt="The TV after a Steal: the Card goes to the Thief"><br>
      <sub><b>Steal</b>: the Card goes to the Thief</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/images/tv-end.png" width="420" alt="The TV at the end of the game: the winner and the final ranking"><br>
      <sub><b>End of the game</b>: the winner and the final ranking</sub>
    </td>
  </tr>
</table>

### On the phone

<table>
  <tr>
    <td align="center">
      <img src="docs/images/phone-join.png" width="200" alt="The phone of a guest who joins: the name and the avatar"><br>
      <sub><b>Join</b>: a name and an avatar</sub>
    </td>
    <td align="center">
      <img src="docs/images/phone-position.png" width="200" alt="The phone of the active player: the Position of the 9th Card on the Timeline"><br>
      <sub><b>Your Turn</b>: select the Position</sub>
    </td>
    <td align="center">
      <img src="docs/images/phone-steal.png" width="200" alt="The phone of the Thief: the Position for the Steal"><br>
      <sub><b>Steal</b>: another Position</sub>
    </td>
    <td align="center">
      <img src="docs/images/phone-end.png" width="200" alt="The phone of the winner"><br>
      <sub><b>End of the game</b>: you win</sub>
    </td>
  </tr>
</table>

## Features

- The TV shows the game. Guests join on their phones with a QR code. There is no app to install.
- The Songs play from your own music files on the TV, or from Spotify on your speaker (Spotify Connect).
- Each player builds a Timeline of Cards in the order of their years. A right title and artist earns a Token.
- Tokens buy a Steal of the Card in another player's Turn, a Skip to the next Card or a Trade for a new Card.
- The host can look up the original year of each Song, so a remaster does not count with its own year.
- Phoneless players play too: the host plays their Turn on the TV.
- The host runs the game from the TV: pause, undo a move, switch off a bad Song or fix its title, artist and year.
- One player can be the host on their phone too: choose the Collections, the speaker and the volumes, start and end the game, and judge the answers.
- The screens are in Polish and English. A reload of any screen loses nothing.

## How to play

Each player starts with 1 Card on their Timeline and 2 Tokens. On your Turn a Song plays, but you do not see its title or year. On your phone you select the Position on your Timeline where its year fits. Then you can type the title and the artist to earn a Token.

The other players can pay a Token to steal. If your Position is wrong and the Thief's Position is right, the Thief gets the Card. The Reveal shows the year. A right Position keeps the Card on your Timeline. When a player reaches the Target number of Cards, the Round is played to its end, and the player with the most Cards wins.

The app has its own rules and does not copy a rulebook. The full rules are in the [feature docs](docs/features/README.md): [turn](docs/features/turn.md), [steal](docs/features/steal.md), [tokens](docs/features/tokens.md), [game end](docs/features/game-end.md).

## What you need

- A laptop on the TV and a phone for each guest, all on the same home network.
- Docker, or Node 24 and pnpm.
- Music, from one of these or from both:
  - Your own music files. They play on the TV page and need no account.
  - Spotify, today the only Music service. You need a Spotify Premium account, your own Spotify app and a Spotify Connect speaker. See [Spotify](docs/music-services/spotify.md), also for the Spotify rules and your risk.
- Collections of Songs: CSV files with Spotify song links or the paths of your music files (see [Songs](#songs)).

## Quick start (Docker)

```bash
git clone https://github.com/dariuszpaluch/music-party-game.git
cd music-party-game
cp .env.example .env     # then set SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET,
                         # MUSIC_PARTY_PUBLIC_URL=http://<laptop-ip>:3007
                         # and MUSIC_PARTY_LOGIN_URL=http://127.0.0.1:3007
# put your CSV files in ./decks
docker compose up -d --build
```

With only your own music files you need no Spotify keys. Set `MUSIC_DIR` instead: [Run without Spotify](docs/setup.md#run-without-spotify).

- The TV: open `http://127.0.0.1:3007/admin` on the laptop.
- The phones: scan the QR code on the TV, or open `http://<laptop-ip>:3007/`.

Why the app needs two addresses: [docs/setup.md](docs/setup.md#the-two-addresses). The other ways to run the app: [docs/setup.md](docs/setup.md).

## Songs

The repo has no Collections for a party. You make your own. A Collection is a CSV file in `./decks`. Each row names a Spotify link, a music file or both. To add a Song from Spotify, open its menu in the Spotify app, choose Share > Copy song link, and paste the link into a new row:

```csv
artist,title,year,spotify,file
Roy Orbison,"Oh, Pretty Woman",1964,https://open.spotify.com/track/<id>,
Some Band,Some Song,1999,,rock/some-song.mp3
```

The `file` column works when `MUSIC_DIR` is set. When a Song has both, the file plays, and Spotify plays only when the file cannot. A row can leave out the title, the artist and the year: the app takes them from the tags of the file or from Spotify. The full format and where to find Songs: [docs/collections.md](docs/collections.md).

## Development

```bash
pnpm install
pnpm dev     # no Spotify needed: a fake speaker and the sample Collection
pnpm check   # name check, format, lint, typecheck and Jest
```

`pnpm dev` serves the TV at `http://127.0.0.1:3007/admin`. Tests, the e2e specs and CI: [CONTRIBUTING.md](CONTRIBUTING.md#development). The map of the code: [docs/architecture.md](docs/architecture.md). What each feature does: [docs/features/](docs/features/README.md).

## Docs

- [`docs/setup.md`](docs/setup.md): how to install and run the app.
- [`docs/party.md`](docs/party.md): how to run a party as the host.
- [`docs/collections.md`](docs/collections.md): how to make Collections.
- [`docs/music-services/`](docs/music-services/README.md): the Music services (today only Spotify) and how to add one.
- [`docs/features/`](docs/features/README.md): what each feature does, how it is built and where it differs from the design.
- [`docs/architecture.md`](docs/architecture.md): the map of the code, the rules it must keep and the shared parts.

## Contributing

Bugs, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE), Copyright (c) 2026 Dariusz Paluch. Third-party code, fonts and images: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
