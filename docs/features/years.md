# Years and the Year check

## What it does

- The year of a Song always comes from the collection files (the Collection year). A Song has one year, also when it is in several files or rows: the year of its strongest row. A row with the status `confirmed` is stronger than a row without it. Among rows of the same strength, the earliest year wins. A row without a year is the weakest. The Deck, the Song list and the Year check use this year. It does not depend on the picked Collections. A Year check never changes the year of a Card.
- Many Collections have the Spotify year of a remaster or compilation. The host can run a Year check: it looks up the Original year in MusicBrainz. On the Song list the host checks the selected songs ("Sprawdź rok") or one row. In the settings the host checks all songs without a result.
- A Year check runs only when the host starts it. Nothing starts it by itself: not the server start, not opening the Song list or the settings.
- A Year check looks up one song at a time, at most 1 per second. "Zatrzymaj" empties the queue; the look-up in progress still gives its result.
- The results stay only in the server memory. A new server start has none. Original years are never stored.
- A song whose Original year differs from its Collection year has an Unsure year: the Song list shows a warning ("MusicBrainz: 1990"). The warning stays until the host decides or the server restarts. "No match" in MusicBrainz is no warning: there is no other year to choose.
- On a warning the host chooses: "Zostaw" keeps the Collection year, the MusicBrainz button takes the Original year, and "Wpisz rok" opens the song editor. Each choice writes the year and the status `confirmed` into every row of the Song, in every Collection file that has it: the year is now a Confirmed year. A Song with one `confirmed` row is never checked again. A save in the song editor confirms the year too, also when the year stays the same. This is how the host confirms a Song that has no warning.
- All Collections are of the same kind: a Year check checks the Songs of every Collection, and the host can change the year of every Song. The app ignores the `year_source` column of older files.
- A row without a year (a Collection with only Spotify links) gets the Spotify album year in the game. It is not in the Year check. The host can type its year in the song editor: that writes it into the CSV row.

## Unsure rule

The Original year is the earliest `first-release-date` among hits with score 90 or more, the same cleaned title and the same main artist. A result has a reason when no such hit exists, when MusicBrainz says later than the Collection year, or when the hits disagree in a way that does not show a clear earliest year. The exact thresholds are in `assess.ts` and its test. The Song list warns when the Original year differs from the Collection year (`isUnsureYear`), with the reason when there is one.

## Design

Design notes:
- The Song list has no year band. A small progress sits in its top right corner, only while a check runs. Its numbers count all Collections, whatever the Collection filter says.
- The progress has a stop button, which canvas F8 does not show: a check of many songs takes minutes, and the host needs a way out.
- The settings window keeps its own year block next to the list.
- Canvas F8 opens the year choice as a popover on hover. The app opens it on a click, as a line under the row: a TV remote has no hover. The CSV button says "Zostaw 1984 · CSV" (canvas: "1984 · CSV"), the word of the ticket.

## Code

- `src/server/years/assess.ts` (`assessYear`) - the pure rule that finds the Original year and the reason.
- `src/server/years/yearRoutes.ts` - `createYears`: the queue (one worker), the results in memory and the host routes. The MusicBrainz client and its fake are in the same folder.
- `src/server/collections/songYear.ts` (`withSongYears`) - the rule for the one year of a Song. `loadCollections` applies it to every row, so no caller has to choose between years.
- `src/server/collections/confirmedYear.ts` - `writeConfirmedYear` writes a Confirmed year into the collection files. `src/server/collections/yearChangeLog.ts` (`appendYearChanges`) writes the change log. `src/server/years/moveFixedYears.ts` moves the old kv key `years` into the files once.

## Decisions and limits

- Two routes write a Confirmed year: `PUT /api/host/songs/:spotifyId/year` ("Zostaw" and the MusicBrainz button) and `PUT /api/host/songs/:spotifyId` (the song editor). Both write the year and the status into every collection file that holds the song, except broken ones, and drop the result of the song from memory.
- Every change of a year in a CSV adds a line to `year-changes.log` in the Collections folder, one for each file where the year changed. The fields, with a tab between them: the time (UTC), who changed it (`host` or `year-check`), the file name, the old year, the new year, the Spotify id, the artist, the title. The old year is empty when the file had none. When the rows of one file had different years, the field has all of them (`1985,1980`). A save that keeps the year adds no line. A line from the one-time move says `host`.
- There is no backup of the CSV files, so the log is the only record of an old year. The game never reads it. The log write runs in the same queue as the CSV writes. When it fails on a host save, the year stays saved and the server log has the error.
- The song editor does not write an unchanged year of a Song whose files have no year: that year is from Spotify, and the game never writes a Spotify year to a CSV.
- A write keeps every other byte of the file: the other rows and columns, the quotes, the line ends, a BOM and the last newline. Only the year cell and the status cell of the song's rows change. A file that has both already is not written. A file without the `year` or `status` column gets it at the end of the header; the other rows stay shorter, which the reader accepts (`relax_column_count`). The file is read as bytes (latin1), so a file in another encoding than UTF-8 is not damaged.
- When a file has no `year` or `status` column and any of its rows has text after the last column, the save fails, no file changes, and the server log names the file and the line: the new column would take the place of that text.
- Before a write, the reader reads the new text again. When a cell other than the year and the status of the Song would change, or when the writer does not find a row that the reader finds, the save fails in the same way.
- When a file has two columns with the same name, the last one counts, for the reader and for the writer.
- A write goes to a temp file in the same folder, then a rename replaces the file. A crash leaves the old file or the new one, never half a file. A read-only folder fails the write with 409 `collections-read-only`: the Song list says so and nothing changes. So in a read-only folder the song editor also cannot save the title of a Song that is not confirmed.
- When a rename fails after the first file, the temp files go away and the host sees an error. The files then have different years. The next save of the Song writes the rest.
- The game knows one value of `status`: `confirmed`. An empty or unknown value means "not checked". The app ignores the `year_checked` column of older files.
- The one-time move (`moveFixedYears`) runs at each server start while the kv key `years` exists. It writes each hand-set year into its CSV row with the status `confirmed`. Then the key keeps only the Confirmed years that no file took, and the key is deleted with its Original years when none is left. A Confirmed year of a song with no row in a writable file (a file that does not parse, or not in any file) is logged and stays in the key, so a later start can write it. When the folder has no CSV file (often a wrong mount) or a write fails (a read-only folder), the move changes nothing, the log says why, and the next start tries again. A Song that already has a year with the status `confirmed` keeps it and counts as moved: the host chose that year later. The check runs in the write queue, so it also sees a save made during the move. When a move stopped between two files of one Song, the next move leaves the second file as it is; the `confirmed` row still gives the year of the Song, and the next save of the Song writes the rest. All CSV writes, also the move, run one at a time, so two writes to one file never lose a change.
- The look-up searches with the CSV title and artist, or with the host's edited text when there is one.
- An empty cleaned query or a refused (4xx) query is "no match" for that song and the queue goes on. A timeout (15 s), a network error, 5xx, or 429/503 after the retries stops the queue.
- The TV polls `GET /years` every 1.5 s while a check runs.
- A full check of all Collections takes hours (1 song per second). Its results are lost when the server stops, so run it on the day you fix the years.
- The reasons in order: no matching hit is `no-match`. An earliest year later than the Collection year is `later-than-collection` (an original cannot come after its Spotify release). The Collection year as the earliest match is clear. One lone hit more than 10 years before the Collection year is `single-hit-far`: one hit cannot confirm a big year difference, and this check comes before the spread check. Hits within 2 years of each other are clear. A year difference over 10 years with only one hit on the earliest year is `candidates-disagree`. A best-scoring hit that is not the earliest is `no-clear-earliest`. Anything else is clear. A hit needs a MusicBrainz score of 90 or more.
- The client waits at least 1.1 s between requests (MusicBrainz allows 1 a second), and callers queue so the wait holds when two searches come at once. A request that takes over 15 s is a network error: the job stops and the host can resume it. The User-Agent is the app name and the host's contact, or the project URL without a contact. The cleaned text has no quotes or Lucene operators, so it is safe inside the quoted phrases of the query. An empty phrase is a bad query (400): no hits.
- The song list of the Year check is cached for 60 s, and read again at each check run and after a Confirmed year. `POST /years/check` without ids takes every song that has no result yet. With `spotifyIds` it takes those songs, also the ones that have a result ("Ponów"). An id the check does not know (a song with only a link, a Confirmed year, an unknown id) is skipped, so a selection of any songs can be checked.
- The worker sets `current` before its first `await`, so the answer of the request that queued a song already shows it in progress. A Confirmed year takes the song out of the queue. A Confirmed year saved while the look-up of that song runs wins: the look-up result is dropped.
- The Song list shows nothing in the check column for a year the Year check never touches (a Confirmed year): the "Skąd rok" column says where it comes from. A result changes the rows and the counts, so `SongListScreen` reads the loaded rows again when the job changes (`refreshKey`).
- Every POST of `useYears` sends `Content-Type: application/json`, also without a body: the server answers 415 without it.
- `deckLoader` does not look up MusicBrainz any more: a song with only a Spotify link gets the Spotify year. Cost: a remaster year can reach a game for such a song. The host fixes it in the song editor, which writes the year into the CSV.
