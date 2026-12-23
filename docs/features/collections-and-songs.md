# Collections and songs

## What it does

- The host chooses one or more Collections in the lobby. At the game start the app builds one Deck from them: songs are unique by Spotify id (the first Collection gives the title and the artist, `years.md` has the rule for the year) and shuffled.
- Until the host chooses, the first Collection by `order` is picked. The host may switch every Collection off. Then "Start gry" is disabled.
- The Song list ("Lista piosenek", in the lobby settings and the game settings) lists all songs of the picked Collections, with search, filters and a preview. The preview plays on the speaker from 0 s and is refused in a running game.
- The Song list window fills the screen. It has no pages: it loads 50 songs, and 50 more when the host scrolls near the end.
- The columns are: the switch, title, artist, year, where the year is from, Collection, actions. The Collection column shows only when the Collection filter covers more than one Collection.
- Every row has a checkbox. The header checkbox selects all loaded songs of the filters ("select all visible"). With a selection, "Wyłącz", "Włącz" and "Sprawdź rok" work on all selected songs, and "Odznacz" clears it. A new search, Collection filter or tab clears the selection.
- A Switched-off song stays off for good (all later games). In a running game it leaves the cards still to come. The song in play stays until the turn ends. An Undo does not put a Switched-off song back into the Deck (`undo.md`). A song switched on in a game comes back from the next game.
- "Edytuj piosenkę" changes title, artist and year (year rules: `years.md`). An edit also changes the Deck still to come and the card in play. It stays after an Undo (`undo.md`). Cards already on a timeline and Dropped cards keep the old text and year.
- The host's "Wyłącz piosenkę" (Omit song) switches the song of the turn off for good (`host-controls.md`).
- The Song list never shows the song of the turn before its reveal (the TV shows the list).

## Collections with only Spotify links

- A row of a collection file needs only the Spotify link. Title, artist and year can be empty: the game gets them from Spotify (`GET /tracks/{id}`: name, artists, album release year). The file's text and year win over Spotify's. A row with all three makes no Spotify call for data.
- After "Start gry" (and the intro) a loading screen shows "N z M" while the server gets the data of one start card per player, the first turn card and 2 cards ahead, in the shuffled order. During the game the deck keeps 2 cards ready in the background.
- A Song that Spotify cannot play leaves the Deck. A failed request keeps it queued. The rules only ever get complete Cards.
- A row without a year gets the Spotify year when it is loaded. The game does not look it up in MusicBrainz (`years.md`).
- The Song list shows such a song only after a screen has shown it (a timeline, or the reveal of its turn), with the game's text and year. A song of a Dropped card is not listed: it was skipped or removed unrevealed, or it was missed and its turn is over. In the lobby the list shows none of them.

## Design

Design notes:
- The Song list is a window over the TV, not a page. "Wróć" is in the footer (canvas F8 has a close button in the header).
- The edit dialog has no cover upload. The "Zapisano w bazie" badge is not shown.

## Code

- Collection files: [../collections.md](../collections.md).
- `src/server/collections/buildDeck.ts` - `buildDeck`, `isComplete`. `collectionRoutes.ts` - `createCollections`; `current()` is the one place that feeds the Deck builder, the Song list and the status (it applies edits).
- `src/server/collections/deckLoader.ts` - `createDeckLoader` (`deal` for the start of a game, `keepCardsReady` around every change). `MusicBackend.track` gets the data; the fake gives made-up data (`fakeTrack`).
- `src/server/songs/songsPage.ts` - `buildSongsPage`: the rows and the counts of the Song list. `listedRow`: what the Song list shows during a game. `songRoutes.ts` reads the game last, so a turn that starts during the request is still hidden.
- `src/server/game/cardsInPlay.ts` - `editCard` gives an edit of a Song to its Card in a running game. `removeFromDeck` takes Switched-off songs out of its Deck. `takeLoaded` adds a loaded Card to its Deck.
- `src/frontend/tv/CollectionPicker.tsx` - the Collection tiles of the lobby. `SongListScreen.tsx` - the Song list.
- Host route `GET /api/host/game/loading` - the progress the loading screen (`DeckLoading`) polls.

## Decisions and limits

- Storage (kv keys): `collections` (the chosen Collections, `null` = first Collection), `switchedOffSongs`, `songEdits`. The app writes the CSV files only for the year, the Year status and the Proposed year of a Song (`years.md`). A list of Switched-off songs saved under the old key `disabledSongs` still loads; the next save writes it under `switchedOffSongs`. A choice saved under the old key `decks` still loads; the next save writes it under `collections`.
- The Collection code is the file name without `.csv`, so two files never share a code. The choice is saved by code (kv key `collections`). Do not rename a file: the saved choice loses it. A choice saved when the code was the file name up to the first `-` still works: an unknown code is read as the first Collection whose file name starts with `<code>-`. A running game stores the names of the picked Collections (`table.collections`), not the codes. A game saved under the old key `table.editions` still loads. Song keys (`switchedOffSongs`, `songEdits`) use the Spotify id and do not hold a code.
- The Deck is built on each read, not saved. The game start copies the cards it needs.
- Spotify's Developer Terms forbid keeping its data. The data of a game lives in the game document (the cards, marked `spotify`) and goes with the table when the host leaves the game ("Zakończ grę"), starts a new one, or when the server starts with a finished game (it leaves the end screen the same way). The end screen of a running server keeps it: it shows the last song, and its undo can go back into the game. The log shows only the Spotify id of such a card. The song editor saves only the text and the year the host changed. Kept after the game: Spotify ids, `songEdits` and the Switched-off songs. A Confirmed year goes into the CSV file; a year from Spotify is written there only when the host types it in the song editor.
- The deck is shuffled once. `table.upcoming` holds the Spotify ids after the ready cards; the rules never read it. A change that would draw from an empty deck while a card still loads waits for it (`deckLoader.keepCardsReady`), so a card that loads too late never ends the game. `MusicBackend.track` gives null when Spotify cannot play a song (the card is dropped) and throws `MusicError('failed')` when the request failed (a rate limit, an outage): the card stays queued. After 2 failures in a row a fill stops. Then a change is refused with `spotify-failed` while the deck is empty (the game stays as it is, the host can try again). "Zakończ grę" and a server start after a game save their change at once, without a wait for a Card. The pause of the song and the answer to "Zakończ grę" can still wait, while the game swaps a Song that Spotify cannot play and the next Card loads.
- A row with a year that is not four digits is skipped (a typo); an empty year is fetched.
- The Collection tile counts only songs that are not switched off. A Collection `.json` that is not valid is logged and gives the defaults, so a typo in a description never hides the songs. An empty or unreadable CSV is "not available". A CSV that cannot be parsed is `broken`. A Collection without `order` goes after the Collections that have it.
- A failed Spotify request in the deck loader (`deckLoader.ts`) keeps the song queued. After 2 failures in a row a fill stops and the queue stays as it is. `deal` tries the same card again. After 2 failures it starts with the loaded Cards when each player gets a Starting card and the first Turn gets a Card, else it refuses with `spotify-failed`. Limit: such a game can start with fewer than 2 Cards ahead, and while the Deck is empty and Spotify stays down, every change of the game except End game is refused with `spotify-failed` (also a Selection, a Confirm and a Pause) until a Card loads. Before each card, `deal` reads the players of the Lobby and the Switched-off songs again: it loads one Starting card per player, the Card of the first Turn and 2 more. The 2 more also cover guests who join between the end of the loading and the start. A request that failed says nothing about the song, but `null` (Spotify cannot play it) does.
- One fill runs at a time, and a caller that comes while one runs waits for it. A fill reads the Collections once (each read parses every CSV file). When the game changed after that, it reads them again before the next Card: a new game with other Collections may have started, or the host may have edited a queued Song. All queued Songs that the Collections do not have any more leave the queue in one change. Limit: a song switched off while a fill runs can still load once. Its Card does not join the Deck.
- `GET /api/host/songs?limit=` gives the first `limit` rows of the sorted list. To load more, the TV asks for a bigger `limit`, and every change (a switch, a save, a Year check result) reads all loaded rows again. One request gives one consistent list: a row never shows twice or goes missing when the order changes.
- `POST /api/host/songs/switch` (`spotifyIds`, `switchedOn`) switches one or many songs off or on. It is the only switch route.
- `GET /api/host/songs?collection=` takes `picked`, `all` or a Collection code. An unknown code shows no songs. `GET /api/host/songs/switched-off-count` counts the Switched-off songs of all Collections (the settings link). The preview and its stop route are refused (`already-started`) while a game runs: the speaker belongs to the turn.
- `PUT /api/host/songs/:spotifyId` writes a changed year into the CSV first (`years.md`). When the text write fails after it, a retry finds the year saved and writes only the text. Only the text fields the host changed go to `songEdits`: the rest may be Spotify data. Two Collections can spell a title in different ways, so the TV sends `collection`, the Collection that gave the row its text, and the save compares with that text. Without `collection` it takes the first Collection that has the Song. The card in play and the cards still to come get the new text and year, because the answer check and the hit check read the turn card.
- `CollectionPicker` hides an empty Collection and shows a damaged one (`broken`), so the host knows to fix the file. A tile is disabled while a save runs: a second tap would compute from the old choice. A tile takes its name, colour and icon from the Collection's `.json`.
