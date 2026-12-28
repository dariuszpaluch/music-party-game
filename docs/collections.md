# Collections

How to make the song lists of the game. A Collection is one CSV file, with an optional `.json` file next to it. What the game does with them: [features/collections-and-songs.md](features/collections-and-songs.md).

## Collection files

The app reads every `*.csv` file of `COLLECTIONS_DIR` as one Collection ([setup.md](setup.md#environment)). A new Collection needs only new files in the folder, no code change. The repo has only a sample Collection for `pnpm dev` (`decks/sample/`). You make your own, or you convert a list you already have.

```csv
artist,title,year,spotify
Roy Orbison,"Oh, Pretty Woman",1964,https://open.spotify.com/track/<id>
,,,https://open.spotify.com/track/<id>
```

- The CSV has a header row (column names ignore case). Only the `spotify` column (a Spotify link of the Song) is required. `artist`, `title`, `year`, `status`, `proposed_musicbrainz` and `proposed_ai` are optional, other columns are ignored. A row without a Spotify link is skipped, and so is a year that is not four digits.
- `status` says who settled the year. `confirmed`: you confirmed or changed it in the Song list. `auto-confirmed`: a Year check confirmed it. `to-confirm`: you must decide, and until then the game uses `proposed_musicbrainz`, then `proposed_ai`, then `year`. Empty: not checked.
- `proposed_musicbrainz` is the other year that MusicBrainz gave. `pending` means that Claude answered and MusicBrainz did not answer yet: the next Year check asks MusicBrainz. Empty on a `to-confirm` row: MusicBrainz has no match. `proposed_ai` is the answer of Claude: a year or `unknown`. When both give the same other year, the check changes `year` and leaves `proposed_musicbrainz` empty.
- The check asks Claude only with `ANTHROPIC_API_KEY` and `HOST_KEY`. `YEAR_CHECK_AI_MODEL` and `YEAR_CHECK_AI_LIMIT` set the model and the number of Songs ([setup.md](setup.md#environment)).
- The app writes only these four columns: `year`, `status`, `proposed_musicbrainz` and `proposed_ai`. It adds a missing one at the end, and keeps the rest of the file as it is.
- A row without title, artist or year gets them from Spotify when a game starts. A row with all three makes no Spotify call for data: Spotify only plays it.
- The Collection code is the file name without `.csv` (`rock-classics.csv` -> `rock-classics`). The saved choice of Collections uses it, so do not rename a file.
- Each year the app changes in a CSV file adds a line to `year-changes.log` in the same folder, with the old and the new year. The app never reads this file.
- A Song has one year, also when it is in several files. The year with the strongest status wins: `confirmed`, then `auto-confirmed`, then `to-confirm`, then no status. Between `to-confirm` rows, one with `pending` loses to one without it. Then the earliest year wins. A Year check copies the winning year to the other files. When two files have different `confirmed` years for one Song, the check changes neither: save the right year in the Song list.

## The `.json` file

The `.json` file with the same name as the CSV is optional. It describes how the Collection looks in the lobby:

```json
{
  "name": "Rock 🇵🇱 🇬🇧",
  "color": "#FB81B5",
  "icon": "zap",
  "order": 5
}
```

| Field | Meaning | Without it |
| --- | --- | --- |
| `name` | Name on the tile, in the Song list and on the TV | the file name without `.csv` |
| `color` | Colour of the tile, `#RRGGBB` | grey `#B8B8C8` |
| `icon` | An icon of the app: a name from `lucide.json` or `vinyl`, `disco-ball` | `disc`; an unknown name shows `vinyl` |
| `order` | Place in the list, smallest first. The first Collection is picked until the host chooses | after the Collections with `order`, by file name |

A missing or broken `.json` does not hide the Collection: the server logs it and uses the defaults.

## Copy a song link by hand

1. In the Spotify app, open the menu of the Song and choose Share > Copy song link.
2. Paste the link into the `spotify` column of a new row.

The app takes only song links: `https://open.spotify.com/track/<id>`. A `spotify:track:<id>` address does not work.

## Where to get song lists

Two public sources list songs of the card game this app is inspired by. Download them by hand and turn them into your own CSV files. The app downloads nothing.

- <https://hitster.jumboplay.com/hitster-assets/gameset_database.json>: card number -> Spotify id.
- <https://github.com/andygruber/songseeker-hitster-playlists> (MIT): CSV files with `Card#,Artist,Title,Year`.

I play with my own Collections. They are not in the repo. If you want them, write to me at <dariusz.paluch.it@gmail.com>.
