# Years and the Year check

## What it does

- The year of a Song always comes from the collection files (the Collection year). A Song has one year, also when it is in several files or rows: the year of its strongest row. The order of the statuses is `confirmed`, `auto-confirmed`, `to-confirm`, no status. Among rows of the same strength, the earliest year wins. A row without a year is the weakest. The Deck, the Song list and the Year check use this year. It does not depend on the picked Collections. A Year check never changes the year of a Card.
- Many Collections have the Spotify year of a remaster or compilation. The host can run a Year check: it looks up the Original year in MusicBrainz. On the Song list the host checks the selected songs ("Sprawdź rok") or one row. In the settings the host checks all Songs without a Year status. The settings show how many Songs the check still has to take.
- A Year check runs only when the host starts it. Nothing starts it by itself: not the server start, not opening the Song list or the settings.
- A Year check looks up one song at a time, at most 1 per second. "Zatrzymaj" empties the queue; the look-up in progress still gives its result.
- The check writes its result into every row of the Song, in all files. The year of the Song does not change. The result stays after a server restart, and the server keeps no result in memory.

| MusicBrainz result | `status` | `proposed_musicbrainz` |
|---|---|---|
| The Original year is the Collection year | `auto-confirmed` | empty |
| The Original year is another year, also a year with a doubt | `to-confirm` | the Original year |
| No match | `to-confirm` | empty |

- An `auto-confirmed` Song shows as checked ("z CSV · sprawdzony"). A `to-confirm` Song has an Unsure year.
- Every run starts with a copy step, also a run for chosen Songs. The year, the status and the Proposed year of the strongest row go to the rows of the Song that differ, for all Songs in all files, with no look-up. This covers a new file, a hand edit and a write of the check that failed part-way. A Song with rows that differ counts as a Song to take.
- A check never replaces `confirmed`. A check of chosen Songs skips a `confirmed` Song and checks an `auto-confirmed` or `to-confirm` Song again: the new result replaces the status and the Proposed year. A check of all Songs does not take these Songs.
- The game does not read a row whose year is not four digits (`1985?`). When such a row is `confirmed`, the check leaves out its Song: no look-up, no copy step, no write. The server log names the Song once after each server start. The host corrects the year in the CSV.
- Any write error stops the check, and the host sees the reason: the folder is read-only, or another write error. The saved Songs stay saved.
- The Song list shows a warning for an Unsure year: "MusicBrainz: 1990" with the Proposed year, or "MusicBrainz: brak" when there was no match. The warning stays until the host decides, also after a server restart.
- On a warning the host chooses: "Zostaw" keeps the Collection year, the MusicBrainz button takes the Proposed year (no button without one), and "Wpisz rok" opens the song editor. Each choice writes the year and the status `confirmed` into every row of the Song, in every Collection file that has it: the year is now a Confirmed year. The Proposed year stays in the file. A Song with one `confirmed` row is never checked again. The host can also change the year of an `auto-confirmed` Song: the status becomes `confirmed`. A save in the song editor confirms the year too, also when the year stays the same. This is how the host confirms a Song that has no warning.
- All Collections are of the same kind: a Year check checks the Songs of every Collection, and the host can change the year of every Song. The app ignores the `year_source` column of older files.
- A row without a year (a Collection with only Spotify links) gets the Spotify album year in the game. It is not in the Year check. The host can type its year in the song editor: that writes it into the CSV row.

## Original year rule

The Original year is the earliest `first-release-date` among the hits with a MusicBrainz score of 90 or more, the same cleaned title and the same main artist. A hit with a year before 1900 or after 2100 does not count: the host cannot save such a year. Without such a hit there is no match. The check never settles another year by itself, so it does not matter how sure that year is: a later year, hits that disagree and one far hit all give a Proposed year. The file does not keep a reason, and no screen shows one.

## Design

Design notes:
- "No match" in MusicBrainz gives a warning too. Before, it gave none, because there was no other year to choose. Now a Song without a warning has a year that the check or the host confirmed, or it is not checked yet.
- A new check of an `auto-confirmed` Song can find another year or no match. The Song then gets `to-confirm`: the host asked for the new check.
- The Song list has no year band. A small progress sits in its top right corner, only while a check runs. Its numbers count all Collections, whatever the Collection filter says.
- The progress has a stop button, which canvas F8 does not show: a check of many songs takes minutes, and the host needs a way out.
- The settings window keeps its own year block next to the list.
- Canvas F8 opens the year choice as a popover on hover. The app opens it on a click, as a line under the row: a TV remote has no hover. The CSV button says "Zostaw 1984 · CSV" (canvas: "1984 · CSV"), the word of the ticket.

## Code

- `src/server/years/originalYear.ts` (`findOriginalYear`) - the pure rule that finds the Original year.
- `src/server/years/yearRoutes.ts` - `createYears`: the queue (one worker), the copy step at the start of a run, the result of a look-up (`toCheckedYear`) and the host routes. The MusicBrainz client and its fake are in the same folder.
- `src/server/collections/songYear.ts` (`withSongYears`, `findUnevenSongs`, `isUnsureYear`) - the Year statuses and the rule for the one year of a Song. `loadCollections` applies it to every row, so no caller has to choose between years.
- `src/server/collections/confirmedYear.ts` - writes the years into the collection files: `writeConfirmedYear` for the host, `writeCheckedYear` and `copySongYears` for the Year check. `src/server/collections/setYearInCsv.ts` changes the text of one file and refuses a write that would lose text. `src/server/collections/yearChangeLog.ts` (`appendYearChanges`) writes the change log. `src/server/years/moveFixedYears.ts` moves the old kv key `years` into the files once.

## Decisions and limits

- Two routes write a Confirmed year: `PUT /api/host/songs/:spotifyId/year` ("Zostaw" and the MusicBrainz button) and `PUT /api/host/songs/:spotifyId` (the song editor). Both write the year and the status into every collection file that holds the song, except broken ones.
- Every change of a year in a CSV adds a line to `year-changes.log` in the Collections folder, one for each file where the year changed. The fields, with a tab between them: the time (UTC), who changed it (`host` or `year-check`), the file name, the old year, the new year, the Spotify id, the artist, the title. The old year is empty when the file had none. When the rows of one file had different years, the field has all of them (`1985,1980`). A save that keeps the year adds no line. A line from the one-time move says `host`.
- There is no backup of the CSV files, so the log is the only record of an old year. The game never reads it. The log write runs in the same queue as the CSV writes. When it fails on a host save, the year stays saved and the server log has the error. A Year check writes the log lines before it changes a file: when the log write fails, the check stops and no year changes. When a file write fails after the log write, the log has a line for a change that did not happen. The next check writes the change and adds the line again.
- The song editor does not write an unchanged year of a Song whose files have no year: that year is from Spotify, and the game never writes a Spotify year to a CSV.
- A write keeps every other byte of the file: the other rows and columns, the quotes, the line ends, a BOM and the last newline. Only the year, status and `proposed_musicbrainz` cells of the song's rows change. A file that has the values already is not written. A file without a column that the write needs gets it at the end of the header; the other rows stay shorter, which the reader accepts (`relax_column_count`). The file is read as bytes (latin1), so a file in another encoding than UTF-8 is not damaged.
- The first write of a Proposed year adds the `proposed_musicbrainz` column to a file. A write without one does not add the column. A text there that is not four digits counts as empty, and only a new Proposed year replaces it.
- Of two rows with the same year and status, the one with a Proposed year is stronger, then the earliest Proposed year. So the copy step gives the same result for any order of the files.
- When a file lacks a column that the write needs and any of its rows has text after the last column, the save fails, no file changes, and the server log names the file and the line: the new column would take the place of that text.
- Before a write, the reader reads the new text again. When a cell other than the year, the status and the Proposed year of the Song would change, or when the writer does not find a row that the reader finds, the save fails in the same way.
- When a file has two columns with the same name, the last one counts, for the reader and for the writer.
- A write goes to a temp file in the same folder, then a rename replaces the file. A crash leaves the old file or the new one, never half a file. A read-only folder fails the write with 409 `collections-read-only`: the Song list says so and nothing changes. So in a read-only folder the song editor also cannot save the title of a Song that is not confirmed.
- When a host save fails after the first file, the game puts the old bytes back into the files that it already replaced, with a temp file and a rename. The host sees an error, nothing changed, and the change log gets no line. Without this step, the next Year check could copy the old year over the new one. When a file cannot get its old bytes back, it keeps the new year: the server log names the file, and the change log gets its line. The files then have different years. The next save of the Song writes all files.
- When a write of the Year check fails after the first file, the files stay as they are and the next check makes the rows equal. After a new check of a chosen Song, the older result can be the stronger one and come back: repeat the check of that Song. The temp files go away after every failed write.
- The game knows three values of `status`: `confirmed`, `auto-confirmed` and `to-confirm`. An empty or unknown value means "not checked". The copy step adds no `status` column when the strongest row has no status, and it keeps an unknown value there.
- Before the check writes a result, it reads the files again. When the Song now has another year or a `confirmed` row, it writes nothing. With another year, the Song still waits for a check.
- The copy step writes each file once, not once for each Song.
- The app ignores the `year_checked` column of older files.
- The one-time move (`moveFixedYears`) runs at each server start while the kv key `years` exists. It writes each hand-set year into its CSV row with the status `confirmed`. Then the key keeps only the Confirmed years that no file took, and the key is deleted with its Original years when none is left. A Confirmed year of a song with no row in a writable file (a file that does not parse, or not in any file) is logged and stays in the key, so a later start can write it. When the folder has no CSV file (often a wrong mount) or a write fails (a read-only folder), the move changes nothing, the log says why, and the next start tries again. A Song that already has a year with the status `confirmed` keeps it and counts as moved: the host chose that year later. The check runs in the write queue, so it also sees a save made during the move. When a move stopped between two files of one Song, the next move leaves the second file as it is; the `confirmed` row still gives the year of the Song, and the next Year check writes the rest. All CSV writes, also the move, run one at a time, so two writes to one file never lose a change.
- The look-up searches with the CSV title and artist, or with the host's edited text when there is one.
- An empty cleaned query or a bad query (400) is "no match" for that song and the queue goes on. A timeout (15 s), a network error, any other 4xx or 5xx (429 and 503 only after the retries), or an answer without a list of recordings stops the queue. The check then writes nothing for that song: such an answer says nothing about its year.
- The TV polls `GET /years` every 1.5 s while a check runs.
- A full check of all Collections takes about 40 minutes for 2200 Songs (1 request in 1.1 s). The results stay in the files, so the host can stop the check and go on another day.
- The client waits at least 1.1 s between requests (MusicBrainz allows 1 a second), and callers queue so the wait holds when two searches come at once. A request that takes over 15 s is a network error: the job stops and the host can resume it. The User-Agent is the app name and the host's contact, or the project URL without a contact. The cleaned text has no quotes or Lucene operators, so it is safe inside the quoted phrases of the query. An empty phrase is a bad query (400): no hits.
- The song list of the Year check is cached for 60 s, and read again at each check run and after a Confirmed year. It is also read again after each write of the check, and when a file changed during the read. So the status never says that a check ended together with the counts from before its last write. `POST /years/check` without ids takes every song that has no Year status. With `spotifyIds` it takes those songs, also the ones that have a Year status ("Ponów"). An id the check does not know (a song with only a link, a `confirmed` year, an unknown id) is skipped, so a selection of any songs can be checked.
- The worker sets `current` before its first `await`, also before the copy step, so the answer of the request that queued a song already shows it in progress. A Confirmed year takes the song out of the queue. A Confirmed year saved while the look-up of that song runs wins: the check finds it in the file and drops its result.
- The Song list shows nothing in the check column for a year the Year check never touches (a `confirmed` year): the "Skąd rok" column says where it comes from. A result changes the rows and the counts, so `SongListScreen` reads the loaded rows again when the job changes (`refreshKey`).
- Every POST of `useYears` sends `Content-Type: application/json`, also without a body: the server answers 415 without it.
- `deckLoader` does not look up MusicBrainz any more: a song with only a Spotify link gets the Spotify year. Cost: a remaster year can reach a game for such a song. The host fixes it in the song editor, which writes the year into the CSV.
