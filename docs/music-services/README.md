# Music services

A Music service plays Songs on the Speaker. The host logs in to it on the TV. Today the app has one Music service:

- [Spotify](spotify.md) - what the account needs, the Spotify rules and your risk, and the Spotify data that the app deletes.

You need no Music service when every Song has a Song file: see [Run without Spotify](../setup.md#run-without-spotify).

How the game uses the music (the order of the Music sources, the stop rule, volumes, Background music, covers, music problems): [features/music.md](../features/music.md).

## Add a Music service

In the code a Music service is one more Music source, next to the Song file and Spotify. The game rules do not change.

1. **The id of the Song.** Add a key for the new service to `SongSources` (`src/shared/collections.ts`) and to `cardSchema` (`src/server/game/state.ts`). Without the second one the saved game loses it.
2. **The CSV column.** Read the link of the new service in `rowSourcesOf` (`src/server/collections/parseCsv.ts`). Give an id to a Song that has only this link in `songIdOf` (`songId.ts`): at most 40 letters and digits, never equal to the id of another Song. Do not change the ids of the Songs that have one today: the song edits, the Switched-off songs and the Play history use them.
3. **The adapter.** Write one file that gives a `MusicSource` (`src/server/music/musicSource.ts`), and add its name to `MusicSource['name']`. `spotifySource.ts` is an example. The comments of the type hold the rules. The most important one: `stop` resolves only when nothing of this source plays, else two songs can play at once.
4. **The order.** Put the adapter in the list of `createSpeaker` (`src/server/music/speaker.ts`). The place in the list is its place in the order.
5. **The login and the device.** The login routes, the picked Speaker, the lobby alert and the "Połącz Spotify" button work only for Spotify. A new service needs its own. The volume controls also know only the Spotify Speaker and the Song files. When no picked Song has a Song file, "Ciszej" / "Głośniej" are locked without a Spotify Speaker (`src/frontend/tv/game/SongControls.tsx`), and all volume controls are locked when this Speaker has no volume (`src/frontend/hostControls/music/isVolumeLocked.ts`). Unlock them for the new service. The keys go to `src/config.ts`, `.env.example` and [setup.md](../setup.md#environment).
6. **The start of a game.** `isSpotifyNeeded` (`buildDeck.ts`) is true when a Song has no Song file. A Song that has the new link must not need Spotify. `requireMusicSource` (`src/main.ts`) must accept the keys of the new service.
7. **The missing data.** A row without a title, an artist or a year gets them from the tags or from Spotify (`deckLoader.ts`). Add the new service there, or say in [collections.md](../collections.md) that its rows need all three.
8. **The cover.** The Reveal takes the cover from the Song file, then from Spotify (`src/server/music/songCovers.ts`). Without a change here, a Song that has only the new link shows a placeholder. To show covers of the new service, ask it there and add its image hosts to `COVER_SOURCES` (`cover.ts`), because the browser blocks other hosts. Also change `CoverCredit.tsx`: it credits Spotify for every cover that is not from a file.
9. **The leak check.** Add the new id to the secrets in `src/simulation/leaks.ts`: no screen may get it before the Reveal.

Then add a page for the service here: what the account needs, its rules, and the data that the app sends and keeps.
