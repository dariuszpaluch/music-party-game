# Decks and songs

## What it does

- The host picks one or more editions (decks) in the lobby. The app builds one deck: songs are unique by Spotify track id (the first edition wins) and shuffled at the game start.
- Until the host chooses, the first edition by `order` is picked. The host may switch every edition off. Then "Start gry" is disabled.
- "Lista piosenek" (lobby settings and game settings) lists all songs of the picked decks, with search, filters and a preview. The preview plays on the speaker from 0 s and is refused in a running game.
- A song switched off is kept off for good (all later games). In a running game it leaves the cards still to come. The song in play stays until the turn ends. A song switched on in a game comes back from the next game.
- "Edytuj piosenkę" changes title, artist and year (year rules: `years.md`). An edit also patches the deck still to come and the card in play. Cards already on a timeline or in the discard pile keep the old text.
- The host's "Pomiń piosenkę" switches the song of the turn off for good (`host-controls.md`).

## Design

Design notes:
- The song list is a window over the host screen, not a page. "Wróć" is in the footer.
- The edit dialog has no cover upload. The "Zapisano w bazie" badge is not shown.
- A hand-fixed year cannot go back to the MusicBrainz year with a button (the button shows only in a conflict).

## Code

- Deck files: app `README.md` ("Deck files").
- `src/server/decks/buildDeck.ts` - `buildDeck`. `deckRoutes.ts` - `createDecks`; `current()` is the one place that feeds the deck builder, the song list and the status (it applies edits).

## Decisions and limits

- Storage (kv keys): `decks` (the pick, `null` = first edition), `disabledSongs`, `songEdits`. The CSV files are read only.
- The edition code is the file name without `.csv`, so two files never share a code. The pick is saved by code (kv key `decks`). Do not rename a file: the saved pick loses it. A pick saved when the code was the file name up to the first `-` still works: an unknown code is read as the first edition whose file name starts with `<code>-`. A running game stores the names of the picked editions, not the codes. Song keys (`years`, `disabledSongs`, `songEdits`) use the track id and do not hold a code.
- The deck is built on each read, not saved. The game start copies the cards it needs.
- A song that Spotify cannot play, and that the game swapped for the next card, is not put back by an undo.
