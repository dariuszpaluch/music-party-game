# Original years (MusicBrainz)

## What it does

- Many editions have the Spotify year of a remaster or compilation. The host can check the original year in MusicBrainz, for one song or for all songs.
- A check looks up each track one at a time, at most 1 per second. It saves after each track, so a stop or restart loses at most one track.
- Each song has a result: no entry (not checked), `ok` (MusicBrainz year), `unsure`, or `fixed` (by hand, never asked again).
- Editions where every row has `year_source` `card` have a printed year. They are never checked.
- The deck uses the year in this order: hand fix, printed year, `ok` MusicBrainz year, CSV year. An unsure track keeps its CSV year.
- Where to start a check: "Lata ze Spotify" in the lobby settings (progress, "Niepewne · N z M", "Pokaż na liście piosenek"), or the band "Lata z MusicBrainz" on the song list ("Sprawdź niesprawdzone", "Sprawdź" / "Ponów" in a row, "Zatrzymaj").
- "Zatrzymaj" empties the queue. The look-up in progress is saved.
- Edit dialog: the year (1900-2100) has a pill (MusicBrainz, potwierdzone, konflikt). In a conflict the first "Zapisz" is blocked until the host picks the MusicBrainz year or ticks "Potwierdź dane".

## Unsure rule

Code: `src/server/years/assess.ts`. The year is the earliest `first-release-date` among hits with score 90 or more, the same cleaned title and the same main artist.

A track is unsure when:
- no such hit exists (`no-match`);
- that year is later than the CSV year (`later-than-csv`);
- the CSV year is more than 10 years later and only one hit holds the earliest year (`candidates-disagree`);
- one matching hit is more than 10 years before the CSV year (`single-hit-far`, checked before the spread);
- the hits spread over more than 2 years and the best-scoring hit is not the earliest (`no-clear-earliest`).

It is `ok` when the earliest hit is the CSV year, or the hits agree within 2 years, or two or more hits confirm a big gap.

A conflict is an unsure entry that has an `mbYear`. "No-match" is unsure but not a conflict.

## Design

Boards: `Host-Songs-Years`, `Host-Songs-Years-B`, `Host-Songs-Years-B-Checking`, `Host-Songs-Years-Edit` (and `-Mb`, `-Manual`, `-Blocked`), `Host-Songs-Years-Unsure`, `Host-Settings`.

Differences from the canvas: the band numbers count all editions, whatever the deck filter says. The settings window keeps its own year block next to the list.

## Code

- `src/server/years/musicBrainz.ts` - real client: one request at a time, at least 1.1 s apart, retry with back-off on 429/503. User-Agent `MusicParty/1.0 ( $MUSICBRAINZ_CONTACT )`.
- `src/server/years/assess.ts` - the pure unsure rule.
- `src/server/years/yearRoutes.ts` - `createYears`: the queue (one worker), the kv key `years`, host routes. `POST /api/host/years/check { trackIds? }`, `/stop`, `GET /years`, `PUT /api/host/songs/:trackId`.
- `src/server/years/saveYear.ts` - the pure rule of a hand save.
- `src/server/years/fakeMusicBrainz.ts` - tests and e2e. The e2e fake says 1990 for the Kombi song (CSV 1984), so it is unsure with a conflict.
- `src/server/text/normalize.ts` - title and artist cleaning (also used by the answer check).
- `src/frontend/host/YearsBand.tsx`, `YearsBar.tsx`, `YearsPanel.tsx`, `useYears.ts`.

## Decisions and limits

- A year is fixed only through `PUT /api/host/songs/:trackId`. It saves the year in the kv key `years` and the title and artist in `songEdits`. `saveYear`: a MusicBrainz year gives `ok`, a confirmed or changed year gives `fixed`, an unchanged year changes nothing, an unresolved conflict is refused with 409 `year-conflict`.
- The look-up searches with the CSV text, not the edited text.
- An empty cleaned query or a refused (4xx) query is "no match" for that track and the queue goes on. A timeout (15 s), a network error, 5xx, or 429/503 after the retries stops the queue.
- The track list is cached for 60 s.
- The TV polls `GET /years` every 1.5 s while a check runs.
- A full check of all editions takes hours (1 track per second). Run it days before a party.

## Tests

- Jest: `server/years/assess.test.ts`, `server/years/musicBrainz.test.ts`, `server/years/saveYear.test.ts`, `server/years/yearRoutes.test.ts`, `server/text/normalize.test.ts`, `frontend/host/YearsBand.test.tsx`.
- e2e: `years.spec.ts`, `songEdit.spec.ts`.
