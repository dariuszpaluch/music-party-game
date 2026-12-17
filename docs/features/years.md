# Original years (MusicBrainz)

## What it does

- Many editions have the Spotify year of a remaster or compilation. The host can check the original year in MusicBrainz, for one song or for all songs.
- A check looks up each track one at a time, at most 1 per second. It saves after each track, so a stop or restart loses at most one track. "Zatrzymaj" empties the queue; the look-up in progress is saved.
- Each song has a result: no entry (not checked), `ok` (MusicBrainz year), `unsure`, or `fixed` (by hand, never asked again).
- Editions where every row has `year_source` `card` have a printed year. They are never checked.
- The deck uses the year in this order: hand fix, printed year, `ok` MusicBrainz year, CSV year. An unsure track keeps its CSV year.
- A row without a year (a deck with only Spotify links) is not in the host's check. The game looks it up once when it loads the card, with the Spotify album year in place of the CSV year. MusicBrainz often answers 503: this look-up does not retry and waits at most 4 s. Late or failed, the card keeps the Spotify year and the song is unsure (`lookup-failed`).
- Such an entry has no `csvYear`. After the game ("Zagraj jeszcze raz", a new start, a server start in the lobby) its unsure entries are deleted, because their year is Spotify's (`forgetSpotifyYears`). An `ok` MusicBrainz year and a hand fix stay.

## Unsure rule

The year is the earliest `first-release-date` among hits with score 90 or more, the same cleaned title and the same main artist. A track is unsure when no such hit exists, when MusicBrainz says later than the CSV year, or when the hits disagree in a way that does not show a clear earliest year. The exact thresholds are in `assess.ts` and its test.

A conflict is an unsure entry that has an `mbYear`. "No match" is unsure but not a conflict.

## Design

Design note: the band numbers count all editions, whatever the deck filter says. The settings window keeps its own year block next to the list.

## Code

- `src/server/years/assess.ts` (`assessYear`) - the pure unsure rule. `saveYear.ts` - the pure rule of a hand save.
- `src/server/years/yearRoutes.ts` - `createYears`: the queue (one worker) and the host routes. The MusicBrainz client and its fake are in the same folder.

## Decisions and limits

- A year is fixed only through `PUT /api/host/songs/:trackId`. It saves the year in the kv key `years` and the title and artist in `songEdits`. An unresolved conflict is refused with 409 `year-conflict`.
- The look-up searches with the CSV title and artist, not the host's edited text.
- The first "Zapisz" is blocked while MusicBrainz and the deck disagree on an unsure year. The host picks the MusicBrainz year or ticks "Potwierdź dane", then saves.
- An empty cleaned query or a refused (4xx) query is "no match" for that track and the queue goes on. A timeout (15 s), a network error, 5xx, or 429/503 after the retries stops the queue.
- The TV polls `GET /years` every 1.5 s while a check runs.
- A full check of all editions takes hours (1 track per second). Run it days before a party.
