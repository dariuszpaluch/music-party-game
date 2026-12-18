# Code names

Some code still uses old words for the terms of [GLOSSARY.md](../GLOSSARY.md). This list gives the new code word for each old word. "Ticket" is the step of the glossary sync that does the rename (GS 03 - GS 12).

- Use the new word in all new code, tests and docs.
- Code names are camelCase. Routes, test ids, error codes and move names are kebab-case.
- A rename keeps old saved data readable: an old key of a kv document, a cookie or the phone's local storage still loads.

## Renames

| Old word | New word | Ticket | Notes |
| --- | --- | --- | --- |
| `edition` (`EditionCode`, `EditionInfo`, `loadEditions`, `parseEditionCsv`) | `collection` (`CollectionCode`, `CollectionInfo`, `loadCollections`, `parseCollectionCsv`) | GS 03 | |
| `deck` for a Collection (`DeckPicker`, `DeckTile`, `useDecks`, `DecksStatus`, `decksDir`, `src/shared/decks.ts`, `src/server/decks/`, `/api/host/decks`, kv document `decks`, `SongDeckFilter`) | `collection` (`CollectionPicker`, `CollectionTile`, `useCollections`, `CollectionsStatus`, `collectionsDir`, `src/shared/collections.ts`, `src/server/collections/`, `/api/host/collections`, kv document `collections`, `SongCollectionFilter`) | GS 03 | `deck` stays for the Deck of a game: `buildDeck`, `deckSize`, `deck-empty`, `DeckLoading`. |
| `DECKS_DIR` | `COLLECTIONS_DIR` | GS 03 | The app still reads `DECKS_DIR` when `COLLECTIONS_DIR` is not set. |
| `SongsScreen` | `SongListScreen` | GS 03 | |
| `DeckCard` (a song of a collection file) | `Song` | GS 04 | |
| `trackId` (`revealedTrackId`, `/songs/:trackId`) | `spotifyId` (`revealedSpotifyId`, `/songs/:spotifyId`) | GS 04 | |
| `track` for a Song (`track-unavailable`) | `song` (`song-unavailable`) | GS 04 | |
| `disabled` / `enabled` for a Song (`disabledSongs`, `DisabledSongs`, `disabledCount`, `/songs/disabled-count`) | `switchedOff` / `switchedOn` (`switchedOffSongs`, `SwitchedOffSongs`, `switchedOffCount`, `/songs/switched-off-count`) | GS 04 | |
| year source `card` | `printed` | GS 04 | |
| year source `manual` | `fixed` | GS 04 | `YearStatus` already says `fixed`. |
| `mbYear` | `originalYear` | GS 04 | |
| `csvYear`, `later-than-csv` | `collectionYear`, `later-than-collection` | GS 04 | The year in the collection file. |
| `years` for the check (`YearsJobStatus`, `yearsCheck`) | `yearCheck` (`YearCheckStatus`) | GS 04 | |
| `seat` (`requireSeat`, `seatOf`, `src/frontend/phone/seat.ts`) | `player` (`requirePlayer`, `playerOf`, `src/frontend/phone/playerKey.ts`) | GS 05 | |
| `Seat` (the join answer: player id and key) | `JoinedPlayer` | GS 05 | |
| seat token (`Seat.token`, `tokenOf`, cookie `mp_seat`, local storage `music-party-seat`, header `X-Player-Token`) | `playerKey` (`playerKeyOf`, cookie `mp_player_key`, local storage `music-party-player-key`, header `X-Player-Key`) | GS 05 | The old cookie and storage names still load. |
| `late`, `pending` for a player (`joinLate`, `TableView.pending`, `lateTitle`) | `turnSkip` (`joinRunningGame`, `TableView.turnSkip`, `turnSkipTitle`) | GS 05 | |
| `noPhone`, `deviceHost` for a player | `phoneless` | GS 05 | The `phone` flag of a player stays. |
| `guess`, `guesses` | `answer`, `answers` | GS 06 | |
| turn step `guessing` (`toGuessing`, `not-guessing`) | `placing` (`toPlacing`, `not-placing`) | GS 06 | Turn steps: `placing`, `stealing`, `revealed`. |
| `title` step and clock (`titleStep`, `titleMs`, clock `title`, times `titleVoice`, `titleType`) | `answerStep` (`answerMs`, clock `answerStep`, times `answerVoice`, `answerType`) | GS 06 | `title` of a Song stays. |
| `guessVolume` (`guess-volume`, `GUESS_VOLUME_DEFAULT`) | `quietVolume` (`quiet-volume`, `QUIET_VOLUME_DEFAULT`) | GS 06 | |
| `volume` of the reveal (`MusicStatus.volume`, `/music/volume`, `VOLUME_DEFAULT`) | `revealVolume` (`/music/reveal-volume`, `REVEAL_VOLUME_DEFAULT`) | GS 06 | |
| `discard`, `discards`, `discarded` | `dropped`, `droppedCards` | GS 06 | |
| `disable-song`, `disableSong`, move `disable` | `omit-song`, `omitSong`, move `omit-song` | GS 07 | |
| `restart` (`/game/restart`, `restartMove`) | `end-game` (`/game/end-game`, `endGameMove`) | GS 07 | |
| `replay` (`/game/replay`) | `replay-song` (`/game/replay-song`) | GS 07 | |
| move `repeat` | move `repeat-turn` | GS 07 | |
| `autoNext` (`stop-auto-next`, clock and setting `autoNext`) | `autoAdvance` (`stop-auto-advance`) | GS 07 | |
| move `answer` (the host's Verdict) | move `verdict` | GS 07 | This frees `answer` for GS 10. |
| `UndoMove`, `UNDO_MOVES` | `Move`, `MOVES` | GS 07 | |
| `gap`, `gaps`, `slot` for a Position | `position`, `positions` | GS 08, GS 09 | GS 08: the rules, the game state and the simulator. GS 09: the views, the screens and the docs. |
| `GapBounds`, `GapSlot`, `gapText` | `PositionBounds`, `PositionButton`, `positionText` | GS 09 | |
| errors `bad-gap`, `gap-taken` | `bad-position`, `position-taken` | GS 09 | |
| test ids `gap-*`, `host-gap-*`, `steal-gap-*` | `position-*`, `host-position-*`, `steal-position-*` | GS 09 | |
| `selected`, `selectedGap`, `selectGap` | `selection`, `select` | GS 10 | The route `/player/select` stays. |
| the active player's `pick` (`pickGap`, `confirmGap`, `pickedGap`, `/player/pick`, `/game/host-play/pick`) | `confirmSelection`, `confirmedSelection` (`/player/confirm`, `/game/host-play/confirm`) | GS 10 | The phone's "Zatwierdź". |
| `lock-in` (`lockIn`, `LockInAnswer`, `/player/lock-in`, `/game/host-play/lock-in`, move `lock-in`, error `locked-in`) | `answer` (`giveAnswer`, `Answer`, `/player/answer`, `/game/host-play/answer`, move `answer`, error `answer-given`) | GS 10 | The lock-in sends the Answer and ends the Answer step. |
| clock and setting `gapPick` | `selection` | GS 10 | |
| `timer` for a game clock (`Timer`, `TIMERS`, `timerOf`, `TimerRing`) | `clock` (`ClockSetting`, `CLOCK_SETTINGS`, `clockOf`, `ClockRing`) | GS 10 | `CLOCKS` and `ClockName` already exist. |
| `challenger`, `stealer` | `thief` | GS 11 | |
| the thief's `pick` (`StealPick`, `StealWindow.picks`, `thief.picking`, phone screen `StealPick`) | `ConfirmedSelection` (`StealWindow.confirmedSelections`, `thief.selecting`, phone screen `ThiefSelection`) | GS 11 | |
| clock and setting `thiefPick` | `thiefSelection` | GS 11 | |
| `coin` (`coinPop`, `coinOut`) | `token` (`tokenPop`, `tokenOut`) | GS 11 | |
| `exchange` | `trade` | GS 11 | |
| `host` for the TV screen (`src/frontend/host/`, `HostScreen`, `HostGame`, `HostEnd`, `HostGate`, `HostView`, `hostView`, the view stream) | `tv` (`src/frontend/tv/`, `TvScreen`, `TvGame`, `TvEnd`, `TvGate`, `TvView`, `tvView`) | GS 12 | `host` stays for the person: the `/api/host/*` routes, `host-play` and `hostKey`. |

## Exceptions

These keep the old word:

- The CSS `gap` property.
- The HTML `disabled` attribute (also `aria-disabled` and `toBeDisabled`).
- "track" in Spotify URLs, Spotify API fields (`trackUri`, `volume_percent`) and the Spotify adapter (`src/server/music/spotifyMusic.ts`).
- The `decks/` folder in the repo and on the NAS, and the `/decks` path in the container. The name check allows these paths.
- The TV page address `/admin`.
- `pick` in other senses: a speaker, an avatar, the picked Collections.
- `pending` of a Verdict, a login token of Spotify, and JavaScript timers (`setTimeout`, `clockTimer.ts`, Jest fake timers).
