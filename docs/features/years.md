# Original years (MusicBrainz)

## What it does

- Many Collections have the Spotify year of a remaster or compilation. The host can check the original year in MusicBrainz, for one song or for all songs.
- A check looks up each track one at a time, at most 1 per second. It saves after each track, so a stop or a server restart loses at most one track. "Zatrzymaj" empties the queue; the look-up in progress is saved.
- Each song has a result: no entry (not checked), `ok` (MusicBrainz year), `unsure`, or `fixed` (by hand, never asked again).
- Collections where every row has `year_source` `card` have a printed year. They are never checked.
- The deck uses the year in this order: hand fix, printed year, `ok` MusicBrainz year, CSV year. An unsure track keeps its CSV year.
- A row without a year (a deck with only Spotify links) is not in the host's check. The game looks it up once when it loads the card, with the Spotify album year in place of the CSV year. MusicBrainz often answers 503: this look-up does not retry and waits at most 4 s. Too late or failed, the card keeps the Spotify year and the song is unsure (`lookup-failed`).
- Such an entry has no `csvYear`. After the game ("Zakończ grę", a new start, a server start in the lobby) its unsure entries are deleted, because their year is Spotify's (`forgetSpotifyYears`). An `ok` MusicBrainz year and a hand fix stay.

## Unsure rule

The year is the earliest `first-release-date` among hits with score 90 or more, the same cleaned title and the same main artist. A track is unsure when no such hit exists, when MusicBrainz says later than the CSV year, or when the hits disagree in a way that does not show a clear earliest year. The exact thresholds are in `assess.ts` and its test.

A conflict is an unsure entry that has an `mbYear`. "No match" is unsure but not a conflict.

## Design

Design note: the band numbers count all Collections, whatever the Collection filter says. The settings window keeps its own year block next to the list.

## Code

- `src/server/years/assess.ts` (`assessYear`) - the pure unsure rule. `saveYear.ts` - the pure rule of a hand save.
- `src/server/years/yearRoutes.ts` - `createYears`: the queue (one worker) and the host routes. The MusicBrainz client and its fake are in the same folder.

## Decisions and limits

- A year is fixed only through `PUT /api/host/songs/:trackId`. It saves the year in the kv key `years` and the title and artist in `songEdits`. An unresolved conflict is refused with 409 `year-conflict`.
- The look-up searches with the CSV title and artist, not the host's edited text.
- The first "Zapisz" is blocked while MusicBrainz and the deck disagree on an unsure year. The host picks the MusicBrainz year or ticks "Potwierdź dane", then saves.
- An empty cleaned query or a refused (4xx) query is "no match" for that track and the queue goes on. A timeout (15 s), a network error, 5xx, or 429/503 after the retries stops the queue.
- The TV polls `GET /years` every 1.5 s while a check runs.
- A full check of all Collections takes hours (1 track per second). Run it days before a party.
- The unsure rule in order: no matching hit is `no-match`. An earliest year later than the CSV year is `later-than-csv` (an original cannot come after its Spotify release). The CSV year as the earliest match is `ok`: later covers and live versions do not matter. One lone hit more than 10 years before the CSV year is `single-hit-far`: one hit cannot confirm a big gap, and this check comes before the spread check. Hits within 2 years of each other are `ok`. A gap over 10 years with only one hit on the earliest year is `candidates-disagree`. A best-scoring hit that is not the earliest is `no-clear-earliest`. Anything else is `ok`: two or more hits that confirm a big gap show a real remaster or compilation. A hit needs a MusicBrainz score of 90 or more. An unsure track keeps the CSV year until the host fixes it.
- A save (`saveYear`): the MusicBrainz year gives `ok`. A confirmed or changed year gives `fixed`. An unresolved conflict is refused. An unchanged year changes nothing, also when the song has no year in its file: that year is Spotify's and is not kept.
- The client waits at least 1.1 s between requests (MusicBrainz allows 1 a second), and callers queue so the gap holds when two searches come at once. A request that takes over 15 s is a network error: the job stops and the host can resume it. `retry: false` makes a 429 or 503 fail at once, because a game cannot wait minutes for a card. The User-Agent is the app name and the host's contact, or the project URL without a contact. The cleaned text has no quotes or Lucene operators, so it is safe inside the quoted phrases of the query. An empty phrase is a bad query (400): no hits.
- The track list for the check is cached for 60 s, and read again at each check run. `POST /years/check` without ids takes every track that has no result yet. With ids it takes those tracks, also the ones that have a result ("Ponów"). A printed-card track and a hand-fixed track are never looked up. A printed year beats a Spotify year even when the Spotify Collection comes first.
- The worker sets `current` before its first `await`, so the answer of the request that queued a track already shows it in progress. A track that is fixed by hand or looked up while it waited gets no request. A change made during a request (a hand fix, a MusicBrainz year the host picked in the editor) stays: the look-up result replaces only an entry that did not change. A track that is queued while the worker is ending starts it again. A save takes the song out of the queue, so a look-up cannot replace the host's choice.
- `yearStatusOf` (song editor) uses the same order as the server (`saveYear`): the MusicBrainz year wins, also with the box ticked. A 409 from the server counts as a conflict even when the row was opened before the look-up ended as one: the editor shows the block, and `useSongs.save` reads the page again to get the MusicBrainz year. When the "Zapisz" button is blocked it turns disabled while it has the focus, so the focus goes to the way out (the MusicBrainz button).
- The song list shows nothing in the check column for a year the check never touches (printed card, fixed by hand): the "Rok z" column says where it comes from. A result that the check saves changes the rows and the counts, so `SongListScreen` reads the page again when the job changes (`refreshKey`).
- Every POST of `useYears` sends `Content-Type: application/json`, also without a body: the server answers 415 without it.
