# Collections

How to make the song lists of the game. A Collection is one CSV file, with an optional `.json` file next to it. What the game does with them: [features/collections-and-songs.md](features/collections-and-songs.md).

## Collection files

The app reads every `*.csv` file of `COLLECTIONS_DIR` as one Collection ([setup.md](setup.md#environment)). A new Collection needs only new files in the folder, no code change. The repo has only a sample Collection for `pnpm dev` (`decks/sample/`). You make your own, or you convert a list you already have.

```csv
artist,title,year,spotify,file
Roy Orbison,"Oh, Pretty Woman",1964,https://open.spotify.com/track/<id>,
,,,https://open.spotify.com/track/<id>,
Some Band,Some Song,1999,,rock/some-song.mp3
,,,,rock/song-with-tags.mp3
```

- The CSV has a header row (column names ignore case). A row needs one source: `spotify` (a Spotify link of the Song), `file` (a music file, see [Song files](#song-files)) or both. `artist`, `title`, `year`, `status`, `proposed_musicbrainz` and `proposed_ai` are optional, other columns are ignored. A row without a source is skipped, and so is a year that is not four digits.
- `status` says who settled the year. `confirmed`: you confirmed or changed it in the Song list. `auto-confirmed`: a Year check confirmed it. `to-confirm`: you must decide, and until then the game uses `proposed_musicbrainz`, then `proposed_ai`, then `year`. Empty: not checked.
- `proposed_musicbrainz` is the other year that MusicBrainz gave. `pending` means that Claude answered and MusicBrainz did not answer yet: the next Year check asks MusicBrainz. Empty on a `to-confirm` row: MusicBrainz has no match. `proposed_ai` is the answer of Claude: a year or `unknown`. When both give the same other year, the check changes `year` and leaves `proposed_musicbrainz` empty.
- The check asks Claude only with `ANTHROPIC_API_KEY` and `HOST_KEY`. `YEAR_CHECK_AI_MODEL` and `YEAR_CHECK_AI_LIMIT` set the model and the number of Songs ([setup.md](setup.md#environment)).
- The app writes only these four columns: `year`, `status`, `proposed_musicbrainz` and `proposed_ai`. It adds a missing one at the end, and keeps the rest of the file as it is.
- A row can leave out the title, the artist or the year. When a game starts, the app takes what is missing from the tags of the Song file, then from Spotify when the row has a link. A Song that still misses one of the three does not come up in the game. A row with all three makes no Spotify call for data: Spotify only plays it.
- The Collection code is the file name without `.csv` (`rock-classics.csv` -> `rock-classics`). The saved choice of Collections uses it, so do not rename a file.
- Each year the app changes in a CSV file adds a line to `year-changes.log` in the same folder, with the old and the new year. The app never reads this file.
- A Song has one year, also when it is in several files. The year with the strongest status wins: `confirmed`, then `auto-confirmed`, then `to-confirm`, then no status. Between `to-confirm` rows, one with `pending` loses to one without it. Then the earliest year wins. A Year check copies the winning year to the other files. When two files have different `confirmed` years for one Song, the check changes neither: save the right year in the Song list.

## Song files

The `file` column names a music file on the server, for example `rock/some-song.mp3`. It works only when `MUSIC_DIR` is set ([setup.md](setup.md#environment)). Without `MUSIC_DIR` the app ignores the column.

The file plays on the TV page, not on the speaker. The order is fixed: the file first, then Spotify. When the file is missing or the browser cannot play it, a Song with a link plays from Spotify. A Song with only a file is then swapped for the next Card. The app does not convert files. The server log names each missing file once. How it works: [features/music.md](features/music.md).

- The path starts in `MUSIC_DIR`. `rock/song.mp3` and `rock\song.mp3` are the same path.
- The app reads the title, the artist and the year from the tags of the file (for example ID3 in an MP3) when the row does not have them. A year in the tags must have four digits, else the app ignores it. The app does not write this year into the CSV. The server log names each file with broken tags once.
- The Reveal shows the cover that is stored in the file. It must be JPEG, PNG or WebP, at most 5 MB. Without one it shows the cover from Spotify when the row has a link.
- The tags often have the year of a remaster or a compilation, and a Year check does not take a Song without a year in the CSV. Put the year in the CSV when you want to be sure.
- The app opens only `mp3`, `flac`, `m4a`, `aac`, `ogg`, `opus` and `wav` files inside `MUSIC_DIR`. It refuses `..`, a path from the root of the disk and a link that points outside the folder.
- A path with Polish letters works also when the file name comes from a Mac, which stores these letters in another form.
- The id of a Song is its Spotify id. A Song with only a file gets an id from its path. When you change the path, or add a Spotify link later, it is a new Song: it loses its edits of title and artist, its place in the Play history and its switch.
- When a Song is in several rows or files with the same Spotify link, one row can give the link and another one the file. The Song then has both.
- A row with only a file and another row with only a link are two Songs, also when they are the same song. Both can come up in one game. To join them, put the link and the file in one row.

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
