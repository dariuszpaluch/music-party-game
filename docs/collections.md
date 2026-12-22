# Collections

How to make the song lists of the game. A Collection is one CSV file, with an optional `.json` file next to it. What the game does with them: [features/collections-and-songs.md](features/collections-and-songs.md).

## Collection files

The app reads every `*.csv` file of `COLLECTIONS_DIR` as one Collection ([setup.md](setup.md#environment)). A new Collection needs only new files in the folder, no code change. The repo has only a sample Collection for `pnpm dev` (`decks/sample/`). You make your own, or you convert a list you already have.

```csv
artist,title,year,spotify
Roy Orbison,"Oh, Pretty Woman",1964,https://open.spotify.com/track/<id>
,,,https://open.spotify.com/track/<id>
```

- The CSV has a header row (column names ignore case). Only the `spotify` column (a Spotify link of the Song) is required. `artist`, `title`, `year`, `year_source` and `year_checked` are optional, other columns are ignored. The app writes `year` and `year_checked` when you confirm or fix a year in the Song list; it keeps the rest of the file as it is. A row without a Spotify link is skipped, and so is a year that is not four digits.
- A row without title, artist or year gets them from Spotify when a game starts. A row with all three makes no Spotify call for data: Spotify only plays it.
- The Collection code is the file name without `.csv` (`rock-classics.csv` -> `rock-classics`). The saved choice of Collections uses it, so do not rename a file.
- The years of a Collection are Printed years when every row has `year_source` `card`. Those years are never checked in MusicBrainz, and the app never writes them.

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
