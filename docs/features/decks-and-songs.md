# Decks and songs

## What it does

- The host picks one or more editions (decks) in the lobby. The app builds one deck from them: songs are unique by Spotify track id (the first edition wins) and shuffled at the game start.
- A tile shows the number of songs that are switched on. Two groups: "Oryginalne · rok z karty" (the year is printed on the card) and "Pozostałe · rok ze Spotify" (the year can be a remaster or compilation year). Each tile has an info text on hover.
- Until the host chooses, the first edition by `order` is picked. The host may switch every edition off. Then "Start gry" is disabled ("Wybierz co najmniej jedną talię...").
- "Lista piosenek" (lobby settings and game settings) lists all songs of the picked decks: search (title, artist, year, no accents), deck filter, tabs Wszystkie / Włączone / Wyłączone / Niepewne, 50 rows per page. A row has the year and its source ("Rok z": karta, Spotify, MusicBrainz, ręcznie, "niepewny"), a preview and an on/off switch.
- A song switched off is kept off for good (all later games). In a running game it leaves the cards still to come. The song in play stays until the turn ends. A song switched on in a game comes back from the next game.
- Preview plays the song on the speaker from 0 s. It is refused in a running game.
- "Edytuj piosenkę" (pencil, or the "niepewny" chip) changes title, artist and year. See `years.md` for the year rules.
- The host's "Pomiń piosenkę" switches the song of the turn off for good. See `host-controls.md`.
- A song edit also patches the deck still to come and the card in play. Cards already on a timeline or in the discard pile keep the old text.

## Deck files

The deck files are described in the app `README.md` ("Deck files"). New decks need new files only, no code change.

## Design

Boards: `Host-Lobby`, `Host-Songs`, `Host-Songs-Years`, `Host-Songs-Years-Edit` (and `-Mb`, `-Manual`, `-Blocked`), `Host-Songs-Years-Unsure`, `UI-DeckTile`, `DS-DeckTiles`.

Differences from the canvas:
- The song list is a window over the host screen, not a page. "Wróć" is in the footer.
- The "Zapisano w bazie" badge is not shown.
- The edit dialog has no cover upload. The pill for a confirmed year is blue and the MusicBrainz pill is teal.
- A hand-fixed year cannot go back to the MusicBrainz year with a button (the button shows only in a conflict).
- A deck with a broken `.json` file shows "plik uszkodzony" on its tile.

## Code

- `src/server/decks/loadEditions.ts` - reads `DECKS_DIR`. The edition code is the file name up to the first `-`. A second file with a taken code is skipped.
- `src/server/decks/parseCsv.ts` - a row without a track link or a four-digit year is left out and counted.
- `src/server/decks/buildDeck.ts` - merge, unique by track id, shuffle (the random function is injected), `resolveYear` (the year rule of the deck and the list).
- `src/server/decks/deckRoutes.ts` - `createDecks`: host routes, `current()` (the one place that feeds the deck builder, the song list and the status; applies edits), `buildGameDeck()`.
- `src/server/songs/` - `songRoutes.ts` (list, switch, preview), `disabledSongs.ts`, `songEdits.ts`.
- `src/shared/songs.ts`, `src/shared/decks.ts` - shared types.
- `src/frontend/host/DeckPicker.tsx`, `SongsScreen.tsx`, `SongListRow.tsx`, `SongEditDialog.tsx`, `useSongs.ts`, `useDecks.ts`.

## Decisions and limits

- Storage (kv keys): `decks` (the pick, `null` = first edition), `disabledSongs` (track ids), `songEdits` (`{ trackId: { title, artist } }`). The CSV files are read only.
- The pick is saved by edition code. Do not rename the start of a file, or a saved pick and a running game lose it. A game that started before a rename shows the old codes in the TV chip.
- A running game stores the names of the picked editions (for the TV chip), not the codes.
- The deck is built on each read, not saved. The game start copies the cards it needs. The deck and the discard pile never leave the server.
- A song that Spotify cannot play, and that the game swapped for the next card, is not put back by an undo.
- A broken or missing deck folder does not stop the app. The settings say so.
- The deck year order is in `years.md`.

## Tests

- Jest: `server/decks/buildDeck.test.ts`, `server/decks/deckRoutes.test.ts`, `server/songs/songRoutes.test.ts`, `server/songs/songEdits.test.ts`, `frontend/host/SongListRow.test.tsx`, `frontend/host/SongEditDialog.test.tsx`.
- e2e: `decks.spec.ts`, `songs.spec.ts`, `songEdit.spec.ts`. Fixtures: `src/server/decks/fixtures/` (tiny editions that share a track and have rows without a link and without a year; the e2e server uses them).
