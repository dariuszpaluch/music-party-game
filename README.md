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

See [What you need](docs/setup.md#what-you-need).

## Spotify rules and your risk

See [Spotify rules and your risk](docs/music-services/spotify.md#spotify-rules-and-your-risk).

## Run with Docker

See [Run with Docker](docs/setup.md#run-with-docker) and [the two addresses](docs/setup.md#the-two-addresses).

## Run from source

See [Run from source](docs/setup.md#run-from-source).

## Security

See [Security](docs/setup.md#security).

## Environment

See [Environment](docs/setup.md#environment).

## Collection files

See [Collections](docs/collections.md): the file format, how to copy a song link and where to get song lists.

## Data

See [Data and backups](docs/setup.md#data-and-backups) and [what the app deletes of the Spotify data](docs/music-services/spotify.md#what-the-app-deletes).

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md#development).

## Documentation

- [`docs/architecture.md`](docs/architecture.md): the map of the code, the rules it must keep and the shared parts.
- [`docs/features/`](docs/features/README.md): what each feature does, how it is built and where it differs from the design.
- [`docs/setup.md`](docs/setup.md): how to install and run the app.
- [`docs/collections.md`](docs/collections.md): how to make the song lists.
- [`docs/music-services/`](docs/music-services/README.md): the Music services. Today only Spotify.
- [`docs/party.md`](docs/party.md): how to run a party as the host.

## CI and releases

See [CONTRIBUTING.md](CONTRIBUTING.md#ci-and-releases).

## Contributing

Bugs, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE), Copyright (c) 2026 Dariusz Paluch. Third-party code, fonts and images: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
