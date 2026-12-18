# Code names

Some code still uses old words for the terms of [GLOSSARY.md](../GLOSSARY.md). This list gives the new code word for each old word. "Ticket" is the step of the glossary sync that does the rename (GS 03 - GS 12).

- Use the new word in all new code, tests and docs.
- Code names are camelCase. Routes, test ids, error codes and move names are kebab-case.
- A rename keeps old saved data readable: an old key of a kv document, a cookie or the phone's local storage still loads.

## Renames

| Old word | New word | Ticket | Notes |
| --- | --- | --- | --- |
| `edition` (`EditionCode`, `EditionInfo`, `EditionStatus`, `loadEditions`, `parseEditionCsv`, `table.editions` of the kv `game` document) | `collection` (`CollectionCode`, `CollectionInfo`, `CollectionStatus`, `loadCollections`, `parseCollectionCsv`, `table.collections`) | GS 03 | `CollectionStatus` is one Collection. The old-data reader maps `table.editions`. |
| `deck` for a Collection (`DeckPicker`, `DeckTile`, `useDecks`, `DecksStatus`, `decksDir`, `decksPicked`, `src/shared/decks.ts`, `src/server/decks/`, `/api/host/decks`, kv document `decks`, `SongDeckFilter`, the song list query `?deck=`, error code `deck-missing`, start reason `'deck'`, e2e option `decks`, test ids `decks`, `deck-<code>`, `deck-info-<group>`, `decks-summary`, `decks-problem`, `songs-deck`, `docs/features/decks-and-songs.md`) | `collection` (`CollectionPicker`, `CollectionTile`, `useCollections`, `CollectionPickStatus`, `collectionsDir`, `collectionsPicked`, `src/shared/collections.ts`, `src/server/collections/`, `/api/host/collections`, kv document `collections`, `SongCollectionFilter`, `?collection=`, `collection-missing`, `'collection'`, `collections`, test ids `collections`, `collection-<code>`, `collection-info-<group>`, `collections-summary`, `collections-problem`, `songs-collection`, `docs/features/collections-and-songs.md`) | GS 03 | `CollectionPickStatus` is the whole picker: all Collections and the picked ones. It is not `CollectionsStatus`, which is too close to `CollectionStatus`. `deck` stays for the Deck of a game: `buildDeck`, `deckSize`, `deck-empty`, `DeckLoading`. The kv document `collections` reads the old key `decks` (`formerKey`). |
| `DECKS_DIR` | `COLLECTIONS_DIR` | GS 03 | The app still reads `DECKS_DIR` when `COLLECTIONS_DIR` is not set. The `Dockerfile` sets its default under the old name, so a `DECKS_DIR` set at run time still wins. |
| `SongsScreen` | `SongListScreen` | GS 03 | |
| `DeckCard` (a song of a collection file) | `Song` | GS 04 | |
| `trackId` (`revealedTrackId`, `/songs/:trackId`) | `spotifyId` (`revealedSpotifyId`, `/songs/:spotifyId`) | GS 04 | The kv `game` document saves it in each Card: see Song keys. |
| `track` for a Song (`track-unavailable`) | `song` (`song-unavailable`) | GS 04 | |
| `disabled` / `enabled` for a Song (`disabledSongs`, `DisabledSongs`, `disabledCount`, `/songs/disabled-count`) | `switchedOff` / `switchedOn` (`switchedOffSongs`, `SwitchedOffSongs`, `switchedOffCount`, `/songs/switched-off-count`) | GS 04 | |
| song source `card` in the code (`SONG_SOURCES`, `source: 'card'`) | `printed` | GS 04 | The collection CSV files do not change: see Exceptions. |
| year source `manual` (also `YearStatus` of `SongEditDialog.tsx`) | `fixed` | GS 04 | `YearStatus` of `src/shared/years.ts` already says `fixed`. |
| `mbYear` (`picksMb`) | `originalYear` (`usesOriginalYear`) | GS 04 | |
| `csvYear`, `later-than-csv` | `collectionYear`, `later-than-collection` | GS 04 | The year in the collection file. |
| `years` for the check (`YearsJobStatus`, `yearsCheck`) | `yearCheck` (`YearCheckStatus`) | GS 04 | |
| `seat` for a Player (`requireSeat`, `seatOf`, `seatExists`, `seatingRules`, `src/frontend/phone/seat.ts`) | `player` (`requirePlayer`, `joinedPlayerOf`, `playerExists`, `playerRules`, `src/frontend/phone/playerKey.ts`) | GS 05 | A name that holds a `Seat` value takes `joinedPlayer`, not `player`: `seatOf` -> `joinedPlayerOf`, `sim.seats` -> `sim.joinedPlayers`, `seatsInGame` -> `joinedPlayersInGame`, `ableSeats` -> `ableJoinedPlayers`. So it does not meet `state.players` or the count `players`. |
| `Seat` (the join answer: player id and key) | `JoinedPlayer` | GS 05 | |
| seat token (`Seat.token`, `tokenOf`, `findPlayerByToken`, `TOKEN_HEADER`, `TOKEN_BYTES`, `SEAT_COOKIE`, `SEAT_KEY`, cookie `mp_seat`, local storage `music-party-seat`, header `X-Player-Token`) | `playerKey` (`playerKeyOf`, `findPlayerByKey`, `PLAYER_KEY_HEADER`, `PLAYER_KEY_BYTES`, `PLAYER_KEY_COOKIE`, `PLAYER_KEY_STORAGE`, cookie `mp_player_key`, local storage `music-party-player-key`, header `X-Player-Key`) | GS 05 | The old cookie, storage and header names still load. `token` alone is also the Token, so the name check bans only these names. The `token` prop of the phone screens and the `token` argument of the simulator's `send` and `read` are `playerKey` too. |
| saved field `token` of a Player key (kv `game`: `players[].token` and `removed[].token`; the `token` in the phone's saved seat) | `playerKey` | GS 05 | The old-data reader maps `token` to `playerKey` in these places only (step 2 of `game`). The phone reads its old saved value in `playerKey.ts`. `tokens` (the number of Tokens) stays. |
| errors `no-seat`, `unknown-seat` (`actionLog.ts`) | `no-player-key`, `unknown-player` | GS 05 | `no-player` is taken: it is the error for an unknown player id. |
| `late`, `pending` for a player (`joinLate`, `lateJoinRound`, `TableView.pending`, `lateTitle`, `data-pending`, test ids `late-banner`, `tv-pending`, the `pending` prop of `PlayerRow`, the `late` prop and class of `EndChart`) | `turnSkip` (`joinRunningGame`, `turnSkipJoinRound`, `TableView.turnSkip`, `turnSkipTitle`, `data-turn-skip`, test ids `turn-skip-banner`, `tv-turn-skip`, `turnSkip`) | GS 05 | The kv `game` document saves `table.pending`: the old-data reader maps it. Other senses of `late` and `pending` are in Exceptions. |
| `noPhone`, `deviceHost`, host-added for a player (`requireNoPhone`, `deviceHost`, `playerNoPhone`, `addNoPhone`, `data-device="host"`, simulator `join(host)`, "host-added player" in comments and test names, `docs/features/no-phone-mode.md`) | `phoneless` (`requirePhoneless`, `devicePhoneless`, `playerPhoneless`, `addPhoneless`, `data-device="phoneless"`, `join(phoneless)`, `docs/features/phoneless-players.md`) | GS 05 | The `phone` flag of a player stays. The lobby chip of a Phoneless player keeps its label "host". |
| `guess`, `guesses` for the player's part of a Turn (`gameLog.ts` "X guesses <card>", "while the player guesses", "a new card to guess") | `place`, `places` | GS 06 | A Turn is "one player places one Card". `guess` for an Answer becomes `answer`. `guessing` and `guessVolume` have their own rows. |
| turn step `guessing` (`toGuessing`, `not-guessing`) | `placing` (`toPlacing`, `not-placing`) | GS 06 | Turn steps: `placing`, `stealing`, `revealed`. The kv `game` document saves `table.turn.step`: the old-data reader maps the value. |
| `title` step and clock (`titleStep`, `titleMs`, clock `title`, times `titleVoice`, `titleType`, `ClockKind` and `HostStep` `title`, `toTitle`, `TitleAsk`, `TitleAnswer`, i18n `titleAsk`, `titleAskChip`, `titleAskClock`, `titleAskLead`, e2e helpers `titleAsk` and `titleStep`, test ids `title-clock`, `title-countdown`, `title-seconds`) | `answerStep` (`answerMs`, clock `answerStep`, times `answerVoice`, `answerType`, `ClockKind` and `HostStep` `answerStep`, `toAnswerStep`, `AskStepScreen`, `AnswerStepScreen`, i18n `askStep`, `askStepChip`, `askStepClock`, `askStepLead`, e2e helpers `askStep` and `answerStep`, test ids `answer-step-clock`, `answer-step-countdown`, `answer-step-seconds`) | GS 06 | `title` of a Song stays. The tone `title` of `TimerRing` and the CSS class `title` of `TurnClock` stay: they are the colour of the Ask step and the Answer step clocks. `TitleRing` is `AnswerStepRing`. The kv `game` document saves the clock name and the times: the old-data reader maps them. |
| `guessVolume` (`setGuessVolume`, `guess-volume`, `GUESS_VOLUME_DEFAULT`, i18n `guessVolumeLabel`, `guessVolumeHint`, the `guessing` option of `createMusicRoutes`) | `quietVolume` (`setQuietVolume`, `quiet-volume`, `QUIET_VOLUME_DEFAULT`, `quietVolumeLabel`, `quietVolumeHint`, `quietVolumePlays`) | GS 06 | The kv `music` document saves it: the old-data reader maps the key. |
| `volume` of the reveal (`MusicStatus.volume`, `/music/volume`, `VOLUME_DEFAULT`, `setVolume` of `useMusic`, i18n `volumeLabel`, test ids `volume` and `volume-value` of the settings) | `revealVolume` (`/music/reveal-volume`, `REVEAL_VOLUME_DEFAULT`, `setRevealVolume`, `revealVolumeLabel`, test ids `reveal-volume` and `reveal-volume-value`) | GS 06 | The kv `music` document saves it: the old-data reader maps the key. `setVolume` of the speaker (`MusicBackend`) stays. |
| `discard`, `discards`, `discarded` (`table.discard`, "the discard pile") | `droppedCards` for the list (`table.droppedCards`, "the Dropped cards"), `dropped`, `drops` for the rest | GS 06 | The kv `game` document saves `table.discard`: the old-data reader maps it. |
| `disable-song`, `disableSong`, move `disable` (also i18n `disableSongHint`, the `canSkip` and `onSkip` props of `SongControls`) | `omit-song`, `omitSong`, move `omit-song` (`omitSongHint`, `canOmitSong`, `onOmitSong`) | GS 07 | "skip" is the Player's Skip. The kv `game` document saves the move: the old-data reader maps it (step 6). |
| `endGame` of `ending.ts` (the game is over and the Ranking shows) | `finishGame` | GS 07 | Do this before the next row: End game is the Host's action back to the Lobby. |
| `restart` (`restart` of `ending.ts`, `/game/restart`, `restartMove`) | `endGame` (`/game/end-game`, `endGameMove`) | GS 07 | Other senses of `restart` are in Exceptions. |
| play again (i18n `playAgain`, `playAgainTitle`, `playAgainLead`, test id `play-again`, `HostEnd`'s `playAgain`) | i18n `rankingEndGame`, `rankingEndGameTitle`, `rankingEndGameLead`, test id `ranking-end-game`, `endGame` | GS 07 | The End game button of the end screen. The i18n key `endGame` and the test id `end-game` are taken by the button in the settings. |
| play again in the simulator (move kind `playAgain`, `GoOn` `playAgain`, `playAgain`, `playAgainMove`, `playAgainPools`, `playAgainAndStart`, `PLAY_AGAIN_MOVES`, `startAgain`, `startAgainMove`) | move kind `endGame`, `GoOn` `endFinishedGame`, `endGameAndStart`, `endGameAndStartMove`, `endGamePools`, `endGameAndStart`, `END_GAME_MOVES`, `startNextGame`, `startNextGameMove` | GS 07 | `GoOn` `endGame` (nobody is left) stays. |
| `replay` (`/game/replay`, `effects.replayTurn`) | `replay-song` (`/game/replay-song`, `effects.replaySong`) | GS 07 | `replayTurn` is too close to Repeat turn. |
| move `repeat` | move `repeat-turn` | GS 07 | The old-data reader maps the saved move (step 6). |
| `autoNext` (`stop-auto-next`, clock and setting `autoNext`, `autoNextStopped`, `stopAutoNext`, i18n `autoNextStop`, test ids `auto-next-stop`, `time-autoNext`) | `autoAdvance` (`stop-auto-advance`, `autoAdvanceStopped`, `stopAutoAdvance`, `autoAdvanceStop`, `auto-advance-stop`, `time-autoAdvance`) | GS 07 | The kv `game` document saves the clock name, `table.turn.autoNextStopped` and `settings.times.autoNext`: the old-data reader maps them (step 6). |
| `answer` for the Host's Verdict (move `answer`, route `/game/answer`, `answerSchema` of `gameRoutes.ts`) | `verdict` (move `verdict`, `/game/verdict`, `verdictSchema`) | GS 07 | This frees `answer` for GS 10. `judgeAnswer` stays: it judges an Answer. The kv `game` document saves undo moves. Old data has `answer` for the Verdict and new data has `answer` for the Answer, so the old-data reader must know which one it reads. Step 6 of the reader maps `answer` to `verdict`, and a game saved after step 6 keeps its `answer`. |
| `UndoMove`, `UNDO_MOVES` | `Move`, `MOVES` | GS 07 | |
| `gap`, `gaps`, `slot` for a Position | `position`, `positions` | GS 08, GS 09 | GS 08: the rules, the game state and the simulator. GS 09: the views, the routes, the screens and the docs. The kv `game` document saves `table.turn.gap` and `table.turn.steals[].gap`: the old-data reader maps them (step 7). Until GS 09, the views map `position` to the old view fields (`views.ts`), and the simulator and the server tests post and read the old field `gap`. A name that a GS 10 row renames as a whole (`selectGap`, `gapPick` ...) keeps its `gap` until GS 10, so each saved name is renamed once. |
| `GapBounds`, `GapSlot`, `gapText` | `PositionBounds`, `PositionButton`, `positionText` | GS 09 | |
| errors `bad-gap`, `gap-taken` | `bad-position`, `position-taken` | GS 09 | |
| test ids `gap-*`, `host-gap-*`, `steal-gap-*` | `position-*`, `host-position-*`, `steal-position-*` | GS 09 | |
| `selected`, `selectedGap`, `selectGap` | `selection`, `select` | GS 10 | The route `/player/select` stays. The kv `game` document saves `turn.selected`: the old-data reader maps it. |
| the active player's `pick` (`pickGap`, `confirmGap`, `pickedGap`, `/player/pick`, `/game/host-play/pick`, `PickHead`, `PickRing`, `pickGapSub`, phone screen `pick`, simulator `pick`, `rightPick`, `pickFirst`, test id `gap-confirm`) | `confirmSelection`, `confirmedSelection` (`/player/confirm`, `/game/host-play/confirm`, `SelectionHead`, `SelectionRing`, `selectionSub`, phone screen `selection`, simulator `confirm`, `rightConfirm`, `confirmFirst`, test id `confirm-selection`) | GS 10 | The phone's "Zatwierdź". It comes before the Ask step and the Answer step. The phone cannot change it later. The Host can still change it for a Phoneless player in the Answer step, and the Answer sends the Position again. |
| `picking` while a player chooses a Position (watch stage `picking`, `waitPicking`, `isHostPicking`, `hostPicks`) | `selecting` (`waitSelecting`, `isHostSelecting`, `hostSelects`) | GS 10 | |
| `lockedGap` (`PhoneGame.tsx`, `StealOffer.tsx`, `StealPick.tsx`, `StealInfo.tsx`, test id `steal-gap-locked`) | `confirmedSelection` (test id `steal-position-confirmed`) | GS 10 | The active player's Confirmed selection, which a Thief cannot take. |
| `lock-in` (`lockIn`, `LockInAnswer`, `lockInSchema`, `hostLockInSchema`, `lockInAndOpenWindow`, `useLockIn`, `lockInSending`, `/player/lock-in`, `/game/host-play/lock-in`, move `lock-in`, error `locked-in`, test ids `lock-in`, `lock-in-problem`, simulator `rightLockIn`, `GoOn` `lockIn`) | `answer` (`giveAnswer`, `GivenAnswer`, `answerSchema`, `hostAnswerSchema`, `giveAnswerAndOpenWindow`, `useGiveAnswer`, `answerSending`, `/player/answer`, `/game/host-play/answer`, move `answer`, error `answer-given`, test ids `give-answer`, `give-answer-problem`, `rightAnswer`, `GoOn` `giveAnswer`) | GS 10 | The lock-in sends the Answer and ends the Answer step. `Answer` stays the type of a title and an artist (`answer.ts`), so the type with the mode is `GivenAnswer`. |
| clock and setting `gapPick` (`GAP_PICK_MS`, `gapPickTv`, test id `time-gapPick`, `ClockKind` `pick`, test ids `pick-countdown`, `gap-clock`) | `selection` (`SELECTION_MS`, `selectionTv`, test id `time-selection`, `ClockKind` `selection`, test ids `selection-countdown`, `selection-clock`) | GS 10 | |
| `timer` for a game clock (`Timer`, `TIMERS`, `timerSchema`, `TimerRing`, `TimerRingProps`, `TimerRingSize`, `TimerTone`, the `timer` of `TimeField`) | `clock` (`ClockSetting`, `CLOCK_SETTINGS`, `clockSettingSchema`, `ClockRing`, `ClockRingProps`, `ClockRingSize`, `ClockTone`, `clock`) | GS 10 | `CLOCKS`, `ClockName` and `clockSchema` already exist. |
| `challenger`, `stealer` for the player who claims or wins a Steal (`turn.ts`, `TurnMain.tsx`, `RevealMain.tsx`, `steal.test.ts`, `stealRoutes.test.ts`) | `thief`, `thieves` | GS 11 | |
| `stealers`, `challenger` for players who may still claim a Steal (`HostPlayPanel.tsx`, `stealMoves.ts`, `endMoves.ts`) | `playersWhoCanSteal`, `someoneCanSteal` | GS 11 | They are not Thieves yet. |
| the thief's `pick` (`StealPick`, `StealWindow.picks`, `thief.picking`, phone screen `StealPick` and `spick`, `stealPick`, `stealPickMove`, `thiefPicks`, `withPick`, `pickAt`, `stealPickTitle`, `hostThiefPicking`, `stealTagPicking`) | `ConfirmedSelection` (`StealWindow.confirmedSelections`, `thief.selecting`, phone screen `ThiefSelection` and `thiefSelection`, `thiefSelection`, `thiefSelectionMove`, `thiefSelects`, `withThiefSelection`, `selectionAt`, `thiefSelectionTitle`, `hostThiefSelecting`, `stealTagSelecting`) | GS 11 | The kv `game` document saves `table.turn.thief.picking`: the old-data reader maps it. `StealWindow.picks` is only in the views: the game saves the claims in `table.turn.steals`. |
| clock and setting `thiefPick` | `thiefSelection` | GS 11 | |
| `coin` (`coinPop`, `coinOut`) | `token` (`tokenPop`, `tokenOut`) | GS 11 | |
| `exchange` | `trade` | GS 11 | |
| `host` for the TV screen (`src/frontend/host/`, `HostScreen`, `HostGame`, `HostEnd`, `HostGate`, `HostView`, `hostView`, the view stream, `Viewer` kind `'host'` in `hub.ts`, `isHost` in `app.ts`, click log screen `'host'` in `app.ts` and `clickLog.ts`, `LIMITS.host` in `turnLayout.ts`, test ids `host-game`, `host-end`, `host-lobby`, "host screen" in docs) | `tv` (`src/frontend/tv/`, `TvScreen`, `TvGame`, `TvEnd`, `TvGate`, `TvView`, `tvView`, `Viewer` kind `'tv'`, `isTv`, screen `'tv'`, `LIMITS.tv`, test ids `tv-game`, `tv-end`, `tv-lobby`, "TV") | GS 12 | `host` stays for the person: the `/api/host/*` routes, `host-play`, `hostKey`, the test ids of the host's actions (`host-step`, `host-next`, `host-play`, `host-end-steal`) and `'host'` as the name in the action log. |

## Exceptions

These keep the old word:

- The CSS `gap` and `position` properties.
- The HTML `disabled` attribute (also `aria-disabled`, `toBeDisabled`, CSS `:disabled` and `[disabled]`, and the `disabled` prop of a component). A property of song data (`data.disabled`) is not an exception.
- `enabled` of a button or an option (`Segmented`, `SpendActions`, `PhoneGame`) and the browser's `fullscreenEnabled`.
- "track" in Spotify URLs and URIs (also the `TRACK_LINK` pattern of `parseCsv.ts` and `TEST_TRACK_URI`), Spotify API fields (`trackUri`, `volume_percent`) and the Spotify adapter (`src/server/music/spotifyMusic.ts`).
- "track" in the music interface that talks to Spotify (`musicPlayer.ts`, `fakeMusic.ts`): `MusicBackend.track`, `SpotifyTrack`, `fakeTrack`, `trackGate`, `FAKE_UNAVAILABLE_TRACK`. `trackId` and `track-unavailable` are still renamed there.
- "track" of a UI control: the `track` class of `Switch` and of the CSS files, the `track` prop of `Segmented`, the `track` ring of `TimerRing`.
- `manual` of a fetch (`redirect: 'manual'`) and of `renovate.json`.
- `positionMs` and `position_ms`: the playback position in a recording (the Spotify word). It is not a Position.
- `gap` for a difference of years (`MAX_PLAIN_GAP`, "a big gap" in `assess.ts`) and for the time between two requests (`MIN_GAP_MS` of `musicBrainz.ts`).
- `slotFits`: the name of the Needledrop function that `placementIsRight` is ported from.
- `slot` for an entry of the weighted move list of the simulator (`undoMoves.ts`, `endMoves.ts`).
- Until GS 09: the field `gap` of the views and the routes (`gap:`, `"gap":`) in the server and the simulator. The views send it, and the simulator and the tests post and read it.
- The collection CSV files: the `card` column (the card number of a printed Collection) and the value `year_source=card`. The parser keeps reading them, so the files on the NAS and the test fixtures do not change.
- The `decks/` folder in the repo and on the NAS, and the `/decks` path in the container. The name check allows these paths (also the line `decks` of `.dockerignore`).
- `DECKS_DIR`: the old name of the setting, still read when `COLLECTIONS_DIR` is not set.
- The old kv keys `decks`, `table.editions`, `table.pending`, `table.discard` and `gap` of `table.turn` and `table.turn.steals`, and the old saved names `guessing`, `titleVoice`, `titleType`, `guessVolume`, `autoNext`, `autoNextStopped` and the moves `disable` and `repeat`: the old-data reader still reads them (`savedData.ts`, its tests, and "the old key" in the docs).
- The old names of the Player key: the cookie `mp_seat`, the local storage `music-party-seat` and the header `X-Player-Token`. The phone and the server still read them, so a phone that joined before the update gets its player back.
- "2nd edition": the name of a fixture Collection (a printed edition of a game).
- The TV page address `/admin`.
- `host` for the HTTP `Host` header (`req.get('host')`, `isAllowedHost`).
- `pick` in other senses: a speaker, an avatar, the picked Collections, a random choice in tests and the simulator, and the TypeScript `Pick<>` type.
- `pending` in other senses: a Verdict, a login token of Spotify, an input that waits to be sent (`SettingsDialog.tsx`, `SettingsPanel.tsx`) and a font that loads (`NeonSign`).
- `late` for too late: the timeout in `deckLoader.ts` and "a late click" (`src/shared/game.ts`).
- `restart` of the server, the app or a shown time (`app.test.ts`, `musicRoutes.test.ts`, `deckLoader.ts`, `SongControls.tsx`, `docs/party.md`, `docs/architecture.md`), and the Docker `restart: unless-stopped` of `docker-compose.yml`.
- `replay` of a simulator run: `SIM_REPLAY`, `replayPath`.
- `guess` for working out a value: "guess a key", "not guessed from it".
- JavaScript timers: `setTimeout` and its `timer`, `clockTimer.ts`, Jest fake timers, and `timerOf` and `restarted` in `clockTimer.test.ts`.
- The `_Avoid_` lines of `GLOSSARY.md`. The check also skips this file, its own rules (`scripts/name-check/`), the lockfile and `vendor/`. The name of the game that inspired the app is still banned there.

## Song keys

`songEdits`, `disabledSongs` and `years` find a song by its Spotify id: the id in the `spotify` link of the collection file (`parseCsv.ts`). `songEdits` and `years` are objects with the Spotify id as the key. `disabledSongs` is a list of Spotify ids. So the rename of `trackId` needs no step for these documents.

The kv `game` document saves each Card with its `trackId` key, so the rename needs a step there. Cards are in `players[].timeline`, `table.deck`, `table.droppedCards`, `table.turn.card`, `table.lastTrade.card`, `undo[].drawn`, and in the same places of `undo[].snapshot`. The step `{ key: '**.trackId', to: 'spotifyId' }` reaches all of them.

## Name check

`pnpm check:names` fails on an old word of this list in a file name or a line, and gives the file and the line. The rules are in `scripts/name-check/oldWords.ts`:

- `OLD_WORDS`: the old words. A word matches a part of a name (camelCase, kebab-case, snake_case) or a word of prose, also in the plural: `seatToken`, `SEAT_KEY` and "seats" hold `seat`, `pauseAt` does not.
- `EXCEPTIONS`: the Exceptions above, as narrow rules (a file, a text pattern, or both).
- `NOT_RENAMED_YET`: the temporary list of words that are not renamed yet. They pass.

When a ticket has renamed a word, it deletes the word from `NOT_RENAMED_YET`. To keep a word only in some folders for a while, give a RegExp of these paths instead of `'anywhere'`. When the check then finds the word in another sense, add a narrow rule to `EXCEPTIONS` and a line to the Exceptions above.

The check cannot see these old words, because the new code uses the same word: `endGame` of `ending.ts`, `answer` for the Verdict, the saved field `token` of a Player key, `selected`, the clock `title`, `MusicStatus.volume`, `Viewer` kind `'host'`. The ticket renames them by hand. The check also allows a bare `disabled` name in a `.tsx` file, because it reads it as the prop of a button: GS 04 checks these names by hand.

## Old saved data

`KvDocument` reads each kv document through its renames in `SAVED_RENAMES` (`src/server/core/kv/savedData.ts`). This covers `game` (also the snapshots of its undo steps), `collections`, `songEdits`, `disabledSongs`, `years`, `music` and `spotify-auth`. A new kv document needs a row there: the key of `KvDocument` must be a key of `SAVED_RENAMES`.

A ticket that renames a saved key or value adds one new step to the list of the document: `{ key: 'table.pending', to: 'turnSkip' }` or `{ value: 'table.turn.step', from: 'guessing', to: 'placing' }`. `*` in a path is every item of a list or every value of an object. `**` is every depth: `{ key: '**.trackId', to: 'spotifyId' }` renames the key in every place that holds it. Use `**` only for a key with one meaning in the whole document. Never change a step that is already there. A document is saved with the number of its steps, so a read applies only the steps that came after the save. So a name that gets a new meaning later (move `answer`) is safe. When a document gets a new kv key, rename its entry and set `formerKey` to the old key.

The reader refuses these documents, as it refuses a document that fails its schema:

- A `dataVersion` that is not a whole number from 0 to the number of steps. A newer build saved it, and a write would make it older. So after a newer build saved data, do not go back to a build with fewer steps.
- A rename onto a key that is already there.

A step must not rename a key of a `copies` path (`undo`, `snapshot`): later steps then do not find the copies.
